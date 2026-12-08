/*
 * PUDDLEWICK FARM: hand-drawn canvas pictures (no image files needed).
 * Item icons, tools, trees, rocks, crops and buildings are drawn here with shapes and gradients,
 * and cached so they're only drawn once.
 */
(function () {
  'use strict';
  const PF = window.PF;
  const SP = PF.SP = {};
  const TAU = Math.PI * 2;
  const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  SP.EMOJI_FONT = EMOJI_FONT;

  // ------------------------------------------------------------------ colour helpers
  function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function mix(a, b, t) { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); }
  SP.mix = mix;
  SP.dark = (h, t = .25) => mix(h, '#000000', t);
  SP.light = (h, t = .35) => mix(h, '#ffffff', t);
  function rr(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
  SP.rr = rr;
  function hashStr(s) { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }
  SP.hashStr = hashStr;
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
  SP.canvas = canvas;

  // ------------------------------------------------------------------ emoji
  const emojiCache = new Map();
  SP.emoji = function (e, px = 64) {
    const key = e + '|' + px;
    let c = emojiCache.get(key);
    if (!c) {
      c = canvas(px * 1.25, px * 1.25);
      const g = c.getContext('2d');
      g.font = `${px}px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(e, c.width / 2, c.height / 2 + px * .07);
      emojiCache.set(key, c);
    }
    return c;
  };
  // draw an emoji centred at (x, y) with size s (in the current transform units)
  SP.drawEmoji = function (g, e, x, y, s, px = 64) {
    const img = SP.emoji(e, px), k = s * 1.25;
    g.drawImage(img, x - k / 2, y - k / 2, k, k);
  };

  // ------------------------------------------------------------------ item icons
  const iconCache = new Map();
  SP.icon = function (id, px = 64) {
    const key = id + '|' + px;
    let c = iconCache.get(key);
    if (c) return c;
    c = canvas(px, px);
    const g = c.getContext('2d');
    g.translate(px / 2, px / 2); g.scale(px / 2, px / 2);   // draw in a -1..1 box
    const it = PF.ITEMS[id] || { icon: '❓' };
    if (it.cat === 'seed') drawSeed(g, it);
    else if (it.draw) drawShape(g, it.draw);
    else { g.font = `1.5px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(it.icon || '❓', 0, .1); }
    iconCache.set(key, c);
    return c;
  };
  const urlCache = new Map();
  SP.iconURL = function (id) {
    if (!urlCache.has(id)) urlCache.set(id, SP.icon(id, 96).toDataURL());
    return urlCache.get(id);
  };
  SP.toolURL = function (tool, lvl) {
    const key = 'tool:' + tool + lvl;
    if (!urlCache.has(key)) urlCache.set(key, SP.tool(tool, lvl, 96).toDataURL());
    return urlCache.get(key);
  };
  SP.resetURLs = () => urlCache.clear();     // the 3D item pictures arrived (w3-icons.js)

  function drawSeed(g, it) {
    const crop = PF.CROPS[it.crop] || {};
    const col = mix(['#f7d07a', '#a7d8f0', '#f5a3b8', '#b8e0a0', '#d6b8f0', '#ffc59e'][hashStr(it.crop) % 6], '#ffffff', .1);
    g.fillStyle = 'rgba(0,0,0,.18)'; rr(g, -.62, -.72, 1.3, 1.6, .14); g.fill();
    g.fillStyle = col; rr(g, -.68, -.8, 1.3, 1.56, .14); g.fill();
    g.strokeStyle = SP.dark(col, .3); g.lineWidth = .06; g.stroke();
    g.fillStyle = SP.dark(col, .15); g.fillRect(-.68, -.8, 1.3, .22);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(-.03, .05, .5, 0, TAU); g.fill();
    g.font = `.78px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(crop.icon || '🌱', -.03, .1);
    g.fillStyle = '#8a5a2b';
    [[-.45, .6], [-.2, .66], [.2, .64], [.42, .58]].forEach(([x, y]) => { g.beginPath(); g.ellipse(x, y, .06, .04, .4, 0, TAU); g.fill(); });
  }

  function gemPath(g, s) { g.beginPath(); g.moveTo(-.55 * s, -.25 * s); g.lineTo(-.25 * s, -.6 * s); g.lineTo(.25 * s, -.6 * s); g.lineTo(.55 * s, -.25 * s); g.lineTo(0, .65 * s); g.closePath(); }
  function drawShape(g, d) {
    const [kind, c1, c2] = d;
    g.lineJoin = 'round'; g.lineCap = 'round';
    switch (kind) {
      case 'ore': {
        g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(.05, .55, .7, .2, 0, 0, TAU); g.fill();
        const gr = g.createLinearGradient(0, -.6, 0, .6); gr.addColorStop(0, '#b9b4ad'); gr.addColorStop(1, '#7d776f');
        g.fillStyle = gr; g.beginPath(); g.moveTo(-.7, .4); g.lineTo(-.6, -.2); g.lineTo(-.2, -.6); g.lineTo(.4, -.5); g.lineTo(.72, -.05); g.lineTo(.6, .45); g.closePath(); g.fill();
        g.strokeStyle = '#5e5850'; g.lineWidth = .06; g.stroke();
        g.fillStyle = c1;
        [[-.3, -.15, .17], [.2, -.25, .14], [.25, .2, .18], [-.25, .25, .12], [.45, -.05, .1]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); });
        g.fillStyle = 'rgba(255,255,255,.55)'; [[-.34, -.2], [.16, -.3], [.21, .15]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, .05, 0, TAU); g.fill(); });
        break;
      }
      case 'gem': {
        g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(0, .7, .45, .12, 0, 0, TAU); g.fill();
        gemPath(g, 1.2); const gr = g.createLinearGradient(-.6, -.6, .6, .7); gr.addColorStop(0, SP.light(c1, .5)); gr.addColorStop(.5, c1); gr.addColorStop(1, SP.dark(c1, .35));
        g.fillStyle = gr; g.fill(); g.strokeStyle = SP.dark(c1, .45); g.lineWidth = .06; g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = .04; g.beginPath(); g.moveTo(-.66, -.3); g.lineTo(.66, -.3); g.moveTo(-.3, -.3); g.lineTo(0, .78); g.lineTo(.3, -.3); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.arc(-.25, -.5, .08, 0, TAU); g.fill();
        break;
      }
      case 'fish': {
        g.rotate(-.35);
        g.fillStyle = c2; g.beginPath(); g.moveTo(.45, 0); g.lineTo(.9, -.4); g.lineTo(.82, 0); g.lineTo(.9, .4); g.closePath(); g.fill();
        const gr = g.createLinearGradient(0, -.4, 0, .4); gr.addColorStop(0, SP.light(c1, .25)); gr.addColorStop(1, SP.dark(c1, .2));
        g.fillStyle = gr; g.beginPath(); g.ellipse(-.05, 0, .62, .36, 0, 0, TAU); g.fill();
        g.strokeStyle = SP.dark(c1, .4); g.lineWidth = .05; g.stroke();
        g.fillStyle = c2; g.beginPath(); g.moveTo(-.1, -.3); g.quadraticCurveTo(.1, -.6, .25, -.3); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(-.42, -.07, .11, 0, TAU); g.fill();
        g.fillStyle = '#222'; g.beginPath(); g.arc(-.44, -.07, .06, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = .05; g.beginPath(); g.arc(-.2, 0, .2, -1, 1); g.stroke();
        break;
      }
      case 'jar': {
        g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(0, .75, .5, .12, 0, 0, TAU); g.fill();
        g.fillStyle = 'rgba(220,240,255,.9)'; rr(g, -.5, -.45, 1, 1.2, .2); g.fill();
        g.fillStyle = c1; rr(g, -.42, -.15, .84, .82, .16); g.fill();
        g.fillStyle = '#d4a24c'; rr(g, -.55, -.72, 1.1, .3, .08); g.fill();
        g.fillStyle = '#fff6d8'; rr(g, -.3, .05, .6, .35, .06); g.fill();
        g.fillStyle = 'rgba(255,255,255,.6)'; rr(g, -.4, -.38, .12, .9, .06); g.fill();
        break;
      }
      case 'blob': {
        const gr = g.createRadialGradient(-.2, -.2, .1, 0, 0, .8); gr.addColorStop(0, SP.light(c1, .5)); gr.addColorStop(1, c1);
        g.fillStyle = gr; g.beginPath(); g.moveTo(-.7, .5); g.quadraticCurveTo(-.8, -.6, 0, -.6); g.quadraticCurveTo(.8, -.6, .7, .5); g.quadraticCurveTo(0, .7, -.7, .5); g.fill();
        g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(-.25, -.3, .15, .09, -.5, 0, TAU); g.fill();
        break;
      }
      case 'berry': {
        g.fillStyle = '#4caf50'; g.beginPath(); g.ellipse(.1, -.6, .35, .15, -.4, 0, TAU); g.fill();
        [[-.3, 0], [.25, -.05], [0, .35], [-.35, .45], [.35, .4], [0, -.3]].forEach(([x, y]) => {
          const gr = g.createRadialGradient(x - .08, y - .08, .02, x, y, .25); gr.addColorStop(0, SP.light(c1, .5)); gr.addColorStop(1, c1);
          g.fillStyle = gr; g.beginPath(); g.arc(x, y, .25, 0, TAU); g.fill();
        });
        break;
      }
      case 'log': {
        g.fillStyle = c1; rr(g, -.8, -.35, 1.4, .7, .3); g.fill();
        g.fillStyle = '#d9a86c'; g.beginPath(); g.ellipse(.6, 0, .22, .35, 0, 0, TAU); g.fill();
        g.strokeStyle = '#a0703f'; g.lineWidth = .05; g.beginPath(); g.ellipse(.6, 0, .12, .2, 0, 0, TAU); g.stroke();
        g.strokeStyle = SP.dark(c1, .3); g.beginPath(); g.moveTo(-.6, -.1); g.lineTo(.2, -.12); g.moveTo(-.5, .15); g.lineTo(.3, .12); g.stroke();
        break;
      }
      case 'fiber': {
        g.strokeStyle = c1; g.lineWidth = .12;
        for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * .1, .7); g.quadraticCurveTo(i * .35, 0, i * .3 + .1, -.7); g.stroke(); }
        g.fillStyle = '#c9a26b'; rr(g, -.35, .1, .7, .2, .05); g.fill();
        break;
      }
      case 'egg': {
        const gr = g.createRadialGradient(-.2, -.3, .1, 0, 0, .8); gr.addColorStop(0, '#fff'); gr.addColorStop(1, c1);
        g.fillStyle = gr; g.beginPath(); g.ellipse(0, .05, .5, .66, 0, 0, TAU); g.fill();
        g.strokeStyle = SP.dark(c1, .25); g.lineWidth = .05; g.stroke();
        break;
      }
      case 'bottle': {
        g.fillStyle = c1; rr(g, -.4, -.3, .8, 1.05, .22); g.fill(); rr(g, -.2, -.72, .4, .5, .08); g.fill();
        g.strokeStyle = '#c9c0a8'; g.lineWidth = .05; rr(g, -.4, -.3, .8, 1.05, .22); g.stroke();
        g.fillStyle = '#3fa7ff'; g.fillRect(-.22, -.78, .44, .14);
        g.fillStyle = '#8bc34a'; rr(g, -.3, .05, .6, .35, .05); g.fill();
        break;
      }
      case 'pearl': {
        const gr = g.createRadialGradient(-.2, -.25, .05, 0, 0, .6); gr.addColorStop(0, '#fff'); gr.addColorStop(.7, c1); gr.addColorStop(1, '#e8d6ee');
        g.fillStyle = '#7fb6d6'; g.beginPath(); g.ellipse(0, .35, .75, .35, 0, 0, Math.PI); g.fill();
        g.fillStyle = gr; g.beginPath(); g.arc(0, 0, .45, 0, TAU); g.fill();
        break;
      }
      case 'bowl': {
        g.fillStyle = '#ff8fab'; g.beginPath(); g.arc(-.25, -.15, .22, 0, TAU); g.fill();
        g.fillStyle = '#ffd54f'; g.beginPath(); g.arc(.15, -.2, .24, 0, TAU); g.fill();
        g.fillStyle = '#7e57c2'; g.beginPath(); g.arc(-.02, -.3, .18, 0, TAU); g.fill();
        g.fillStyle = '#8bc34a'; g.beginPath(); g.arc(.35, -.05, .16, 0, TAU); g.fill();
        g.fillStyle = '#e0e7ef'; g.beginPath(); g.moveTo(-.75, -.05); g.lineTo(.75, -.05); g.quadraticCurveTo(.7, .65, 0, .65); g.quadraticCurveTo(-.7, .65, -.75, -.05); g.fill();
        g.strokeStyle = '#a9b4c2'; g.lineWidth = .05; g.stroke();
        break;
      }
      case 'sprinkler': {
        g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(0, .6, .55, .16, 0, 0, TAU); g.fill();
        g.fillStyle = '#7d8794'; rr(g, -.45, .2, .9, .4, .12); g.fill();
        g.fillStyle = c1; rr(g, -.12, -.45, .24, .7, .08); g.fill();
        g.fillStyle = SP.light(c1, .2); g.beginPath(); g.arc(0, -.5, .2, 0, TAU); g.fill();
        g.strokeStyle = '#59b8ff'; g.lineWidth = .07;
        [[-1, -.8], [1, -.8], [-.6, -1], [.6, -1]].forEach(([x, y]) => { g.beginPath(); g.moveTo(0, -.55); g.quadraticCurveTo(x * .4, -.9, x * .7, y * .4); g.stroke(); });
        break;
      }
      case 'scarecrow': {
        g.strokeStyle = '#8a5a2b'; g.lineWidth = .12; g.beginPath(); g.moveTo(0, .85); g.lineTo(0, -.3); g.moveTo(-.65, -.05); g.lineTo(.65, -.05); g.stroke();
        g.fillStyle = '#d84f4f'; rr(g, -.35, -.2, .7, .55, .1); g.fill();
        g.fillStyle = '#f3d27a'; g.beginPath(); g.arc(0, -.45, .26, 0, TAU); g.fill();
        g.fillStyle = '#6b4a2b'; g.fillRect(-.42, -.66, .84, .1); rr(g, -.22, -.9, .44, .3, .06); g.fill();
        g.fillStyle = '#222'; g.beginPath(); g.arc(-.09, -.47, .04, 0, TAU); g.arc(.09, -.47, .04, 0, TAU); g.fill();
        g.fillStyle = '#f3d27a'; [[-.7, -.05], [.7, -.05]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, .1, 0, TAU); g.fill(); });
        break;
      }
      case 'fence': {
        g.fillStyle = '#b07a45'; g.strokeStyle = '#7a4f26'; g.lineWidth = .05;
        [-.5, .5].forEach(x => { rr(g, x - .12, -.6, .24, 1.3, .06); g.fill(); g.stroke(); });
        rr(g, -.8, -.35, 1.6, .18, .05); g.fill(); g.stroke(); rr(g, -.8, .15, 1.6, .18, .05); g.fill(); g.stroke();
        break;
      }
      case 'path': {
        g.fillStyle = SP.dark(c1, .2); rr(g, -.8, -.8, 1.6, 1.6, .2); g.fill();
        g.fillStyle = c1; [[-.7, -.7, .65, .65], [.05, -.7, .65, .65], [-.7, .05, .65, .65], [.05, .05, .65, .65]].forEach(([x, y, w, h]) => { rr(g, x, y, w, h, .12); g.fill(); });
        break;
      }
      case 'chest': {
        g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(0, .7, .75, .14, 0, 0, TAU); g.fill();
        g.fillStyle = '#a0662f'; rr(g, -.75, -.25, 1.5, .95, .12); g.fill();
        g.fillStyle = '#c4843f'; rr(g, -.75, -.65, 1.5, .5, .25); g.fill();
        g.fillStyle = '#e0b040'; g.fillRect(-.75, -.28, 1.5, .1); rr(g, -.13, -.32, .26, .3, .05); g.fill();
        g.strokeStyle = '#6b3f17'; g.lineWidth = .05; rr(g, -.75, -.65, 1.5, 1.35, .15); g.stroke();
        break;
      }
      case 'lamp': {
        g.fillStyle = '#3d4250'; g.fillRect(-.07, -.4, .14, 1.2); g.fillRect(-.25, .7, .5, .12);
        g.fillStyle = '#ffd86b'; rr(g, -.25, -.85, .5, .5, .1); g.fill();
        g.strokeStyle = '#3d4250'; g.lineWidth = .07; rr(g, -.25, -.85, .5, .5, .1); g.stroke();
        g.fillStyle = '#3d4250'; g.beginPath(); g.moveTo(-.35, -.85); g.lineTo(0, -1); g.lineTo(.35, -.85); g.fill();
        break;
      }
      case 'beehouse': {
        g.fillStyle = '#c4843f'; rr(g, -.55, -.4, 1.1, 1.1, .1); g.fill();
        g.fillStyle = '#8a5a2b'; g.beginPath(); g.moveTo(-.7, -.4); g.lineTo(0, -.85); g.lineTo(.7, -.4); g.fill();
        g.fillStyle = '#3a2a1a'; g.beginPath(); g.arc(0, .25, .14, 0, TAU); g.fill();
        g.font = `.6px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🐝', .35, -.15);
        break;
      }
      case 'press': {
        g.fillStyle = '#a0662f'; rr(g, -.6, -.1, 1.2, .8, .1); g.fill();
        g.fillStyle = '#7d8794'; g.fillRect(-.06, -.8, .12, .7); rr(g, -.4, -.85, .8, .14, .05); g.fill();
        g.fillStyle = '#ffd54f'; rr(g, -.4, .05, .8, .3, .08); g.fill();
        break;
      }
      case 'loom': {
        g.strokeStyle = '#8a5a2b'; g.lineWidth = .12; rr(g, -.65, -.7, 1.3, 1.35, .05); g.stroke();
        g.strokeStyle = '#ff8fab'; g.lineWidth = .05; for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(i * .13, -.6); g.lineTo(i * .13, .55); g.stroke(); }
        g.fillStyle = '#e9d8ff'; g.fillRect(-.55, .1, 1.1, .4);
        break;
      }
      case 'bag': {
        g.fillStyle = '#d9c39a'; g.beginPath(); g.moveTo(-.55, -.4); g.quadraticCurveTo(-.75, .7, 0, .75); g.quadraticCurveTo(.75, .7, .55, -.4); g.closePath(); g.fill();
        g.fillStyle = '#b99d6b'; rr(g, -.35, -.75, .7, .38, .1); g.fill();
        g.fillStyle = c1; g.beginPath(); g.arc(0, .2, .26, 0, TAU); g.fill();
        g.fillStyle = '#fff'; g.font = `600 .32px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('✦', 0, .22);
        break;
      }
      case 'bench': {
        g.fillStyle = '#b07a45'; rr(g, -.8, -.35, 1.6, .2, .05); g.fill(); rr(g, -.8, 0, 1.6, .22, .05); g.fill();
        g.fillStyle = '#5a5f6b'; g.fillRect(-.7, .2, .1, .5); g.fillRect(.6, .2, .1, .5); g.fillRect(-.7, -.6, .1, .6); g.fillRect(.6, -.6, .1, .6);
        break;
      }
      case 'toolbelt': {
        g.font = `1.5px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🧰', 0, .1);
        break;
      }
      default:
        g.font = `1.4px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('❓', 0, .1);
    }
  }

  // ------------------------------------------------------------------ tools
  const toolCache = new Map();
  SP.tool = function (kind, lvl, px = 64) {
    const key = kind + lvl + '|' + px;
    let c = toolCache.get(key);
    if (c) return c;
    c = canvas(px, px);
    const g = c.getContext('2d');
    g.translate(px / 2, px / 2); g.scale(px / 2, px / 2);
    drawTool(g, kind, PF.TOOL_LEVELS[lvl] ? PF.TOOL_LEVELS[lvl].color : '#9aa3b2');
    toolCache.set(key, c);
    return c;
  };
  function handle(g, x0, y0, x1, y1) {
    g.strokeStyle = '#7a4f26'; g.lineWidth = .2; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.strokeStyle = '#b07a45'; g.lineWidth = .1; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  }
  function drawTool(g, kind, col) {
    const dk = SP.dark(col, .35);
    g.lineJoin = 'round';
    switch (kind) {
      case 'hoe':
        handle(g, -.7, .75, .45, -.5);
        g.fillStyle = col; g.strokeStyle = dk; g.lineWidth = .06;
        g.beginPath(); g.moveTo(.3, -.6); g.lineTo(.75, -.65); g.lineTo(.8, -.15); g.lineTo(.55, -.25); g.closePath(); g.fill(); g.stroke();
        break;
      case 'can':
        g.fillStyle = col; g.strokeStyle = dk; g.lineWidth = .06;
        rr(g, -.55, -.25, .8, .75, .15); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(.2, .05); g.lineTo(.8, -.45); g.lineTo(.85, -.35); g.lineTo(.25, .25); g.closePath(); g.fill(); g.stroke();
        g.strokeStyle = dk; g.lineWidth = .1; g.beginPath(); g.arc(-.15, -.3, .3, Math.PI, 0); g.stroke();
        g.fillStyle = '#59b8ff'; [[.95, -.25], [1, -.05], [.88, .05]].forEach(([x, y]) => { g.beginPath(); g.arc(x * .85, y, .05, 0, TAU); g.fill(); });
        break;
      case 'axe':
        handle(g, -.6, .8, .35, -.55);
        g.fillStyle = col; g.strokeStyle = dk; g.lineWidth = .06;
        g.beginPath(); g.moveTo(.1, -.55); g.quadraticCurveTo(.4, -.95, .75, -.55); g.quadraticCurveTo(.55, -.25, .35, -.15); g.closePath(); g.fill(); g.stroke();
        break;
      case 'pick':
        handle(g, -.55, .8, .2, -.35);
        g.strokeStyle = dk; g.lineWidth = .24; g.lineCap = 'round';
        g.beginPath(); g.moveTo(-.4, -.6); g.quadraticCurveTo(.2, -.55, .75, .05); g.stroke();
        g.strokeStyle = col; g.lineWidth = .14; g.stroke();
        break;
      case 'scythe':
        handle(g, -.5, .85, .1, -.65);
        g.fillStyle = col; g.strokeStyle = dk; g.lineWidth = .05;
        g.beginPath(); g.moveTo(.05, -.65); g.quadraticCurveTo(.75, -.75, .85, -.1); g.quadraticCurveTo(.6, -.5, .05, -.45); g.closePath(); g.fill(); g.stroke();
        break;
      case 'rod':
        g.strokeStyle = '#7a4f26'; g.lineWidth = .12; g.lineCap = 'round'; g.beginPath(); g.moveTo(-.7, .8); g.lineTo(.7, -.75); g.stroke();
        g.strokeStyle = col; g.lineWidth = .07; g.beginPath(); g.moveTo(-.1, .15); g.lineTo(.7, -.75); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = .025; g.beginPath(); g.moveTo(.7, -.75); g.quadraticCurveTo(.85, 0, .55, .45); g.stroke();
        g.fillStyle = '#ff5d73'; g.beginPath(); g.arc(.55, .5, .1, 0, TAU); g.fill();
        g.fillStyle = col; g.beginPath(); g.arc(-.45, .52, .14, 0, TAU); g.fill();
        break;
      case 'wand':
        g.strokeStyle = '#b07a45'; g.lineWidth = .12; g.lineCap = 'round'; g.beginPath(); g.moveTo(-.6, .7); g.lineTo(.25, -.2); g.stroke();
        g.fillStyle = col; g.strokeStyle = dk; g.lineWidth = .05;
        g.beginPath();
        for (let i = 0; i < 10; i++) { const r = i % 2 ? .18 : .42, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(.4 + Math.cos(a) * r, -.38 + Math.sin(a) * r); }
        g.closePath(); g.fill(); g.stroke();
        break;
      case 'seed':
        g.fillStyle = '#8a5a2b'; [[-.2, 0], [.1, .2], [.25, -.15]].forEach(([x, y]) => { g.beginPath(); g.ellipse(x, y, .12, .08, .4, 0, TAU); g.fill(); });
        break;
    }
  }

  // ------------------------------------------------------------------ trees (cached per kind & season)
  const treeCache = new Map();
  const TPX = 48; // pixels per tile for cached sprites
  SP.TPX = TPX;
  SP.tree = function (v, g0, season, big) {
    const key = v + g0 + season + (big ? 'B' : '');
    let c = treeCache.get(key);
    if (c) return c;
    const W = 2.4, H = 3.4;
    c = canvas(W * TPX, H * TPX);
    const g = c.getContext('2d');
    g.scale(TPX, TPX); g.translate(W / 2, H - .35);   // origin = bottom centre of the tile
    const se = PF.SEASONS[season];
    const sc = g0 === 0 ? .4 : g0 === 1 ? .7 : big ? 1.12 : 1;
    g.scale(sc, sc);
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(0, .1, .6, .2, 0, 0, TAU); g.fill();
    if (g0 === 0 && v !== 'palm') {
      g.strokeStyle = '#6b8e3a'; g.lineWidth = .1; g.beginPath(); g.moveTo(0, .1); g.lineTo(0, -.6); g.stroke();
      g.fillStyle = se.leaf2; g.beginPath(); g.ellipse(-.2, -.55, .25, .14, -.5, 0, TAU); g.ellipse(.2, -.7, .25, .14, .5, 0, TAU); g.fill();
      treeCache.set(key, c); return c;
    }
    if (v === 'pine') {
      g.fillStyle = '#6b4a2b'; g.fillRect(-.12, -.6, .24, .7);
      const cols = season === 3 ? ['#5d7f72', '#6e9383', '#86a99a'] : season === 2 ? ['#3f6e4a', '#4c7d55', '#5b8c63'] : ['#2f7a4a', '#3a8c57', '#4aa066'];
      [[-.5, 1.05, .95], [-1.1, .85, .8], [-1.65, .65, .65]].forEach(([y, w, h], i) => {
        g.fillStyle = cols[i]; g.beginPath(); g.moveTo(-w, y); g.lineTo(0, y - h - .2); g.lineTo(w, y); g.closePath(); g.fill();
        g.fillStyle = 'rgba(0,0,0,.12)'; g.beginPath(); g.moveTo(0, y - h - .2); g.lineTo(w, y); g.lineTo(0, y); g.fill();
        if (season === 3) { g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(-w * .55, y - h * .45); g.lineTo(0, y - h - .2); g.lineTo(w * .55, y - h * .45); g.quadraticCurveTo(0, y - h * .3, -w * .55, y - h * .45); g.fill(); }
      });
    } else if (v === 'palm') {
      g.strokeStyle = '#a07040'; g.lineWidth = .22; g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(.35, -1, .1, -2); g.stroke();
      g.strokeStyle = '#c4924f'; g.lineWidth = .06; for (let i = 1; i < 7; i++) { const t = i / 7; const x = .35 * 2 * t * (1 - t) + .1 * t * t, y = -2 * t * t - 1 * 2 * t * (1 - t); g.beginPath(); g.moveTo(x - .1, y); g.lineTo(x + .1, y + .05); g.stroke(); }
      const leaf = season === 3 ? '#7f9a8f' : '#3d9e3a';
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + (i - 2.5) * .55;
        g.fillStyle = i % 2 ? leaf : SP.light(leaf, .15);
        g.beginPath(); g.moveTo(.1, -2); g.quadraticCurveTo(.1 + Math.cos(a) * .7, -2 + Math.sin(a) * .7 - .3, .1 + Math.cos(a) * 1.15, -2 + Math.sin(a) * 1.15 + .35);
        g.quadraticCurveTo(.1 + Math.cos(a) * .5, -2 + Math.sin(a) * .5, .1, -2); g.fill();
      }
      g.fillStyle = '#7a5530'; [[-.05, -1.9], [.2, -1.88], [.08, -1.78]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, .1, 0, TAU); g.fill(); });
    } else {
      g.fillStyle = '#7a5230'; g.beginPath(); g.moveTo(-.18, .05); g.lineTo(-.12, -1); g.lineTo(.12, -1); g.lineTo(.2, .05); g.closePath(); g.fill();
      g.fillStyle = '#5e3e22'; g.fillRect(.02, -.9, .07, .85);
      if (season === 3) {
        g.strokeStyle = '#6b4a2b'; g.lineWidth = .08; g.lineCap = 'round';
        [[-.6, -1.7], [.6, -1.8], [0, -2.2], [-.35, -2], [.35, -2.05]].forEach(([x, y]) => { g.beginPath(); g.moveTo(0, -.95); g.quadraticCurveTo(x * .3, (y - .95) / 2, x, y); g.stroke(); });
        g.fillStyle = 'rgba(255,255,255,.95)';
        [[-.6, -1.72], [.6, -1.82], [0, -2.22], [-.35, -2.02], [.35, -2.07]].forEach(([x, y]) => { g.beginPath(); g.ellipse(x, y, .18, .07, 0, 0, TAU); g.fill(); });
      } else {
        const L = big ? SP.dark(se.leaf, .12) : se.leaf, L2 = se.leaf2;
        [[-.45, -1.35, .55], [.45, -1.35, .55], [0, -1.85, .62], [0, -1.3, .6]].forEach(([x, y, r]) => { g.fillStyle = SP.dark(L, .18); g.beginPath(); g.arc(x, y + .06, r, 0, TAU); g.fill(); });
        [[-.45, -1.4, .5], [.45, -1.4, .5], [0, -1.9, .56], [0, -1.35, .55]].forEach(([x, y, r]) => { g.fillStyle = L; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); });
        g.fillStyle = L2; [[-.25, -1.95, .25], [-.55, -1.5, .2], [.3, -1.6, .22]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); });
        if (se.blossom) {
          const r = SP.hashStr(key);
          g.fillStyle = se.blossom;
          for (let i = 0; i < 14; i++) { const a = (r * (i + 1) % 628) / 100, d = ((r >> (i % 16)) % 70) / 100; g.beginPath(); g.arc(Math.cos(a) * d * .8, -1.6 + Math.sin(a) * d * .55, .07, 0, TAU); g.fill(); }
        }
      }
    }
    treeCache.set(key, c);
    return c;
  };
  SP.treeBox = { w: 2.4, h: 3.4, oy: .35 };   // sprite size in tiles and how far below the tile bottom it reaches

  // ------------------------------------------------------------------ buildings (cached)
  const bCache = new Map();
  SP.building = function (b, state) {
    const key = b.type + '|' + (b.shop || b.owner || '') + '|' + state;
    let c = bCache.get(key);
    if (c) return c;
    const extra = b.type === 'lantern' ? 1.6 : b.type === 'board' ? 1.2 : b.type === 'mailbox' ? .8 : b.type === 'bin' ? .4 : b.type === 'treasure' ? .2 : b.type === 'fountain' ? .5 : 2.2;
    const W = b.w, H = b.h + extra;
    c = canvas(W * TPX, H * TPX);
    const g = c.getContext('2d');
    g.scale(TPX, TPX); g.translate(0, extra);   // (0,0) = top-left of the footprint
    g.lineJoin = 'round';
    SP.drawBuilding(g, b, state);
    c.extra = extra;
    bCache.set(key, c);
    return c;
  };
  SP.clearBuildingCache = () => bCache.clear();

  function windowBox(g, x, y, w, h, lit) {
    g.fillStyle = '#6b4a2b'; rr(g, x - .06, y - .06, w + .12, h + .12, .06); g.fill();
    g.fillStyle = lit ? '#ffe9a6' : '#9fd3f0'; rr(g, x, y, w, h, .04); g.fill();
    g.strokeStyle = '#6b4a2b'; g.lineWidth = .05; g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.stroke();
    if (!lit) { g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.moveTo(x + .05, y + h - .1); g.lineTo(x + w * .4, y + .05); g.lineTo(x + w * .55, y + .05); g.lineTo(x + .15, y + h - .05); g.fill(); }
  }
  function door(g, x, y, w, h, col) {
    g.fillStyle = SP.dark(col, .35); rr(g, x - .06, y - .06, w + .12, h + .06, [.3, .3, 0, 0]); g.fill();
    g.fillStyle = col; rr(g, x, y, w, h, [.25, .25, 0, 0]); g.fill();
    g.fillStyle = '#ffd54f'; g.beginPath(); g.arc(x + w * .78, y + h * .55, .05, 0, TAU); g.fill();
  }
  function roof(g, x, y, w, h, col, overhang = .25) {
    g.fillStyle = SP.dark(col, .3);
    g.beginPath(); g.moveTo(x - overhang, y + h); g.lineTo(x + w * .18, y); g.lineTo(x + w * .82, y); g.lineTo(x + w + overhang, y + h); g.closePath(); g.fill();
    g.fillStyle = col;
    g.beginPath(); g.moveTo(x - overhang + .05, y + h - .12); g.lineTo(x + w * .18 + .05, y + .05); g.lineTo(x + w * .82 - .05, y + .05); g.lineTo(x + w + overhang - .05, y + h - .12); g.closePath(); g.fill();
    g.strokeStyle = SP.dark(col, .15); g.lineWidth = .04;
    for (let yy = y + .35; yy < y + h - .1; yy += .3) { const t = (yy - y) / h, x0 = x + w * .18 - (w * .18 + overhang) * t, x1 = x + w * .82 + (w * .18 + overhang) * t; g.beginPath(); g.moveTo(x0, yy); g.lineTo(x1, yy); g.stroke(); }
  }
  function walls(g, x, y, w, h, col) {
    g.fillStyle = col; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(0,0,0,.06)'; for (let xx = x + .5; xx < x + w; xx += .5) g.fillRect(xx, y, .03, h);
    g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(x, y + h - .12, w, .12);
  }
  function snowOn(g, x, y, w) { g.fillStyle = '#ffffff'; rr(g, x - .1, y - .12, w + .2, .25, .12); g.fill(); }

  SP.drawBuilding = function (g, b, state) {
    const w = b.w, h = b.h;
    const winter = String(state).includes('w');
    const night = false;
    switch (b.type) {
      case 'farmhouse': {
        const lvl = +String(state)[0] || 1;
        const wallC = lvl === 3 ? '#fff3dc' : '#f4e2c4', roofC = lvl === 1 ? '#d9534f' : lvl === 2 ? '#4f86c6' : '#8e5bd6';
        walls(g, .2, .4, w - .4, h - .4, wallC);
        if (lvl >= 2) { g.fillStyle = SP.dark(wallC, .06); g.fillRect(w - 1.8, .9, 1.6, h - .9); }
        roof(g, -.05, -2, w + .1, 2.5, roofC);
        if (lvl === 3) { windowBox(g, 1.2, -1.05, .7, .55); windowBox(g, w - 1.9, -1.05, .7, .55); }
        g.fillStyle = '#8a8f99'; g.fillRect(w - 1.4, -2.2, .45, .9); g.fillStyle = '#6b707a'; g.fillRect(w - 1.5, -2.3, .65, .16);
        windowBox(g, .7, 1.2, .9, .8); windowBox(g, w - 1.6, 1.2, .9, .8);
        door(g, b.T.door - .05 + .0, h - 1.5, 1.1, 1.5, '#8a5a2b');
        if (lvl >= 2) { g.fillStyle = '#e57373'; [[.7, 2.05], [w - 1.6, 2.05]].forEach(([x, y]) => { g.fillStyle = '#8d6e63'; g.fillRect(x - .05, y, 1, .2); g.fillStyle = '#ff8fab'; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(x + .12 + i * .25, y - .02, .08, 0, TAU); g.fill(); } }); }
        if (winter) snowOn(g, .1, -2, w - .2);
        break;
      }
      case 'bin': {
        g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(w / 2, h - .05, w / 2, .15, 0, 0, TAU); g.fill();
        g.fillStyle = '#a0662f'; rr(g, .1, -.2, w - .2, h + .1, .1); g.fill();
        g.fillStyle = '#c4843f'; rr(g, 0, -.45, w, .35, .1); g.fill();
        g.strokeStyle = '#6b3f17'; g.lineWidth = .05; for (let x = .4; x < w - .2; x += .4) { g.beginPath(); g.moveTo(x, -.1); g.lineTo(x, h - .05); g.stroke(); }
        g.font = `.5px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('📦', w / 2, .3);
        break;
      }
      case 'mailbox': {
        g.fillStyle = '#6b4a2b'; g.fillRect(.43, -.1, .14, 1.05);
        g.fillStyle = '#3f7bff'; rr(g, .12, -.6, .76, .5, [.25, .25, .05, .05]); g.fill();
        g.fillStyle = '#ff5d73'; g.fillRect(.78, -.75, .06, .35); g.fillRect(.78, -.75, .2, .12);
        break;
      }
      case 'coop': case 'barn': {
        if (state === 'site') { site(g, w, h, b.type === 'coop' ? '🐔' : '🐄'); break; }
        const red = b.type === 'barn' ? '#c0392b' : '#d0743c';
        walls(g, .1, .2, w - .2, h - .2, red);
        g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = .07; g.strokeRect(.15, .25, w - .3, h - .35);
        roof(g, -.1, -1.7, w + .2, 2.1, b.type === 'barn' ? '#6d4c41' : '#8d6e63', .3);
        const dx = b.T.door, dw = b.type === 'barn' ? 1.6 : 1;
        g.fillStyle = '#5d2e1e'; g.fillRect(dx + .5 - dw / 2, h - 1.6, dw, 1.6);
        g.strokeStyle = '#fff'; g.lineWidth = .08; g.strokeRect(dx + .5 - dw / 2, h - 1.6, dw, 1.6);
        g.beginPath(); g.moveTo(dx + .5 - dw / 2, h - 1.6); g.lineTo(dx + .5 + dw / 2, h); g.moveTo(dx + .5 + dw / 2, h - 1.6); g.lineTo(dx + .5 - dw / 2, h); g.stroke();
        windowBox(g, .5, .9, .7, .6); windowBox(g, w - 1.2, .9, .7, .6);
        g.font = `.7px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(b.type === 'barn' ? '🐄' : '🐔', w / 2, -.75);
        if (winter) snowOn(g, .1, -1.7, w - .2);
        break;
      }
      case 'greenhouse': {
        if (state === 'ruin') {
          g.fillStyle = 'rgba(120,110,90,.35)'; g.fillRect(0, 0, w, h);
          g.strokeStyle = '#7d776f'; g.lineWidth = .14;
          g.strokeRect(.1, .1, w - .2, h - .2);
          for (let x = 1; x < w; x += 1.4) { g.beginPath(); g.moveTo(x, .1); g.lineTo(x + (x % 2 ? .3 : -.2), h * .6); g.stroke(); }
          g.fillStyle = 'rgba(180,220,240,.45)'; [[.3, .3, 1.2, 1], [3, .4, 1.1, .8], [6, 1.5, 1.4, 1.1], [1.5, 3, 1, .9]].forEach(([x, y, ww, hh]) => { g.beginPath(); g.moveTo(x, y); g.lineTo(x + ww, y + .2); g.lineTo(x + ww * .6, y + hh); g.closePath(); g.fill(); });
          g.fillStyle = '#6fae4a'; [[1, h - .4], [4.5, h - .6], [7.5, h - .3], [2.5, 2]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, .3, 0, TAU); g.fill(); });
          g.font = `.8px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🪴', w / 2, h / 2);
        } else {
          // only the glass walls (the inside is open so you can see your crops)
          const glass = 'rgba(190,235,255,.55)';
          g.fillStyle = '#e8f6ff'; g.fillRect(0, -1.6, w, 1.6);
          g.fillStyle = glass; for (let x = .1; x < w - .1; x += 1) { rr(g, x, -1.5, .9, 2.3, .05); g.fill(); }
          g.strokeStyle = '#f4f4f4'; g.lineWidth = .1; g.strokeRect(.05, -1.55, w - .1, 2.45);
          g.fillStyle = 'rgba(255,255,255,.55)'; for (let x = .2; x < w; x += 1) { g.beginPath(); g.moveTo(x, .6); g.lineTo(x + .3, -1.3); g.lineTo(x + .4, -1.3); g.lineTo(x + .1, .6); g.fill(); }
          g.fillStyle = glass; g.fillRect(0, .9, .9, h - .9); g.fillRect(w - .9, .9, .9, h - .9);
          g.fillRect(.9, h - .7, b.T.door - .9, .7); g.fillRect(b.T.door + 1, h - .7, w - b.T.door - 1.9, .7);
          g.strokeStyle = '#ffffff'; g.lineWidth = .08;
          g.strokeRect(0, .9, .9, h - .9); g.strokeRect(w - .9, .9, .9, h - .9);
          g.font = `600 .38px sans-serif`; g.fillStyle = '#2e7d32'; g.textAlign = 'center'; g.fillText('GREENHOUSE', w / 2, -1.7 + .32);
        }
        break;
      }
      case 'shop': case 'shack': {
        const S0 = PF.SHOPS[b.shop] || {};
        const wallC = b.wall || (b.type === 'shack' ? '#9ad0e6' : '#f4e2c4'), roofC = b.roof || '#3fa7ff';
        walls(g, .15, .3, w - .3, h - .3, wallC);
        roof(g, -.05, -1.7, w + .1, 2, roofC);
        // awning
        for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#fff' : roofC; g.beginPath(); g.moveTo(.4 + i * (w - .8) / 6, 1.05); g.lineTo(.4 + (i + 1) * (w - .8) / 6, 1.05); g.lineTo(.4 + (i + 1) * (w - .8) / 6, 1.4); g.quadraticCurveTo(.4 + (i + .5) * (w - .8) / 6, 1.6, .4 + i * (w - .8) / 6, 1.4); g.fill(); }
        windowBox(g, .55, 1.75, 1.1, .85); windowBox(g, w - 1.65, 1.75, 1.1, .85);
        door(g, b.T.door - .05, h - 1.6, 1.1, 1.6, '#8a5a2b');
        // sign
        g.fillStyle = '#8a5a2b'; rr(g, .45, -.6, w - .9, .75, .12); g.fill();
        g.fillStyle = '#fff6e0'; rr(g, .55, -.52, w - 1.1, .6, .1); g.fill();
        g.font = `.48px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(S0.icon || '🏪', .95, -.2);
        g.fillStyle = '#5a3a1a'; g.font = `600 .36px Fredoka, sans-serif`; g.fillText(S0.name || '', w / 2 + .25, -.2, w - 1.8);
        if (winter) snowOn(g, .1, -1.7, w - .2);
        break;
      }
      case 'hall': {
        walls(g, .1, .2, w - .2, h - .2, '#efe6f7');
        g.fillStyle = '#8e5bd6'; g.beginPath(); g.moveTo(-.2, .4); g.lineTo(w / 2, -2); g.lineTo(w + .2, .4); g.closePath(); g.fill();
        g.fillStyle = '#a66bff'; g.beginPath(); g.moveTo(.2, .25); g.lineTo(w / 2, -1.7); g.lineTo(w - .2, .25); g.closePath(); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(w / 2, -.6, .45, 0, TAU); g.fill(); g.strokeStyle = '#5a3f7a'; g.lineWidth = .06; g.stroke();
        g.beginPath(); g.moveTo(w / 2, -.6); g.lineTo(w / 2, -.9); g.moveTo(w / 2, -.6); g.lineTo(w / 2 + .2, -.55); g.stroke();
        for (let i = 0; i < 4; i++) { const x = .6 + i * (w - 1.2) / 3; g.fillStyle = '#ffffff'; g.fillRect(x - .15, .7, .3, h - .9); g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x + .05, .7, .1, h - .9); }
        door(g, b.T.door - .2, h - 1.8, 1.4, 1.8, '#6a37c9');
        g.fillStyle = '#5a3f7a'; g.font = `600 .4px Fredoka, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TOWN HALL', w / 2, .55);
        if (winter) snowOn(g, w / 2 - 1, -2, 2);
        break;
      }
      case 'cottage': {
        walls(g, .2, .4, w - .4, h - .4, '#fbf0de');
        roof(g, -.05, -1.6, w + .1, 2.1, b.roof || '#ff8fab');
        windowBox(g, .55, 1.3, .8, .7); windowBox(g, w - 1.35, 1.3, .8, .7);
        door(g, b.T.door + .05, h - 1.4, .9, 1.4, SP.dark(b.roof || '#ff8fab', .2));
        const V = PF.VILLAGERS.find(v => v.id === b.owner);
        if (V) { g.font = `.5px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(V.face, w / 2, -.5); }
        if (winter) snowOn(g, .1, -1.6, w - .2);
        break;
      }
      case 'fountain': {
        const on = state === 'on';
        g.fillStyle = 'rgba(0,0,0,.15)'; g.beginPath(); g.ellipse(w / 2, h - .3, w / 2, .5, 0, 0, TAU); g.fill();
        g.fillStyle = '#b8b4aa'; g.beginPath(); g.ellipse(w / 2, h / 2 + .1, w / 2, h / 2 - .1, 0, 0, TAU); g.fill();
        g.fillStyle = on ? '#5ec4f0' : '#8a857c'; g.beginPath(); g.ellipse(w / 2, h / 2, w / 2 - .35, h / 2 - .45, 0, 0, TAU); g.fill();
        if (!on) { g.strokeStyle = '#6d6860'; g.lineWidth = .05; g.beginPath(); g.moveTo(1, 1.2); g.lineTo(1.5, 1.5); g.lineTo(1.3, 1.9); g.moveTo(2.8, 1); g.lineTo(2.5, 1.4); g.stroke(); }
        g.fillStyle = '#cfcac0'; rr(g, w / 2 - .25, -.6, .5, 2, .15); g.fill();
        g.fillStyle = '#b8b4aa'; g.beginPath(); g.ellipse(w / 2, -.55, .55, .2, 0, 0, TAU); g.fill();
        if (on) { g.fillStyle = 'rgba(190,240,255,.9)'; g.beginPath(); g.ellipse(w / 2, -.75, .3, .35, 0, 0, TAU); g.fill(); }
        break;
      }
      case 'board': {
        g.fillStyle = '#6b4a2b'; g.fillRect(.15, -.6, .14, 1.5); g.fillRect(w - .29, -.6, .14, 1.5);
        g.fillStyle = '#a0662f'; rr(g, 0, -1.15, w, .95, .08); g.fill();
        g.fillStyle = '#c4843f'; rr(g, .08, -1.07, w - .16, .79, .06); g.fill();
        const n = +state || 0;
        for (let i = 0; i < n; i++) { g.fillStyle = ['#fff6d8', '#ffe0e8', '#e0f3ff'][i % 3]; g.save(); g.translate(.4 + i * .55, -.7); g.rotate((i - 1) * .12); g.fillRect(-.2, -.25, .42, .5); g.fillStyle = '#d84f4f'; g.beginPath(); g.arc(0, -.2, .05, 0, TAU); g.fill(); g.restore(); }
        g.font = `.4px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('📋', w - .35, -1.25);
        break;
      }
      case 'lantern': {
        const lit = state === 'on';
        g.fillStyle = '#3d4250'; g.fillRect(.43, -1.1, .14, 2); g.fillRect(.25, .8, .5, .15);
        g.fillStyle = lit ? '#ffd86b' : '#6b6f7a'; rr(g, .22, -1.55, .56, .55, .12); g.fill();
        g.strokeStyle = '#3d4250'; g.lineWidth = .07; rr(g, .22, -1.55, .56, .55, .12); g.stroke();
        g.fillStyle = '#3d4250'; g.beginPath(); g.moveTo(.12, -1.55); g.lineTo(.5, -1.75); g.lineTo(.88, -1.55); g.fill();
        if (lit) { g.fillStyle = 'rgba(255,240,180,.9)'; g.beginPath(); g.arc(.5, -1.27, .14, 0, TAU); g.fill(); }
        break;
      }
      case 'cave': {
        g.fillStyle = '#6d6058'; g.beginPath(); g.moveTo(-.2, h); g.quadraticCurveTo(-.3, -1, w / 2, -1.2); g.quadraticCurveTo(w + .3, -1, w + .2, h); g.closePath(); g.fill();
        g.fillStyle = '#857469'; g.beginPath(); g.moveTo(.1, h); g.quadraticCurveTo(0, -.6, w / 2, -.8); g.quadraticCurveTo(w, -.6, w - .1, h); g.closePath(); g.fill();
        g.fillStyle = '#1d1a24'; g.beginPath(); g.moveTo(1, h); g.quadraticCurveTo(1, .3, w / 2, .25); g.quadraticCurveTo(w - 1, .3, w - 1, h); g.closePath(); g.fill();
        g.fillStyle = '#a66bff'; [[.6, .5], [3.4, .9], [.9, 1.8]].forEach(([x, y]) => { g.beginPath(); g.moveTo(x, y - .2); g.lineTo(x + .12, y); g.lineTo(x, y + .2); g.lineTo(x - .12, y); g.fill(); });
        g.fillStyle = '#8a5a2b'; rr(g, .9, -1.45, w - 1.8, .5, .08); g.fill();
        g.fillStyle = '#fff6e0'; g.font = `600 .3px Fredoka, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('⛏ GLITTER CAVES', w / 2, -1.2, w - 2);
        break;
      }
      case 'treasure': {
        const open = state === 'open';
        g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(.5, .9, .45, .1, 0, 0, TAU); g.fill();
        g.fillStyle = '#a0662f'; rr(g, .08, .3, .84, .6, .08); g.fill();
        g.fillStyle = open ? '#5a3a1a' : '#c4843f'; rr(g, .08, open ? -.1 : .05, .84, .35, .15); g.fill();
        g.fillStyle = '#ffcc33'; g.fillRect(.08, .3, .84, .07); rr(g, .42, .27, .16, .2, .04); g.fill();
        break;
      }
    }
  };
  function site(g, w, h, emoji) {
    g.setLineDash([.25, .18]); g.strokeStyle = 'rgba(120,80,40,.55)'; g.lineWidth = .08; rr(g, .15, .15, w - .3, h - .3, .2); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(160,110,60,.12)'; rr(g, .15, .15, w - .3, h - .3, .2); g.fill();
    g.fillStyle = '#6b4a2b'; g.fillRect(w / 2 - .06, h / 2 - .2, .12, .9);
    g.fillStyle = '#c4843f'; rr(g, w / 2 - .7, h / 2 - .8, 1.4, .7, .1); g.fill();
    g.font = `.45px ${EMOJI_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🔨' + emoji, w / 2, h / 2 - .45);
  }
})();
