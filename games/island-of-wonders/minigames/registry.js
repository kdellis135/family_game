/*
 * MINI-GAMES: registry + drawing helpers
 * ======================================
 * Every mini-game is ONE file in this folder that calls MiniGames.register({...}).
 * Add the file to index.html (a <script> tag after registry.js) and it joins the rotation.
 *
 * HOW A MINI-GAME WORKS
 *   The host computer runs the simulation (init/input/tick/result). About 20 times a second it sends
 *   the state `st` to the other computers, and EVERY computer draws it (draw). So:
 *     - `st` must be plain JSON (numbers, strings, arrays, plain objects). No functions, no classes.
 *     - Only `draw` runs on every computer. Never change `st` inside draw.
 *     - Players only have ONE button (their key, or Space / mouse click when alone at a computer).
 *       Design for tap, mash, or hold-and-release.
 *
 *   MiniGames.register({
 *     id: 'my-game',                    unique id (also used for passport stats)
 *     name: 'My Game', icon: '🎈',
 *     kind: 'ffa' | 'coop',             ffa = everyone for themselves, coop = the team wins or loses together
 *     boss: true,                       (optional) only used as a boss fight, not in the normal rotation
 *     duel: false,                      (optional) set false if it doesn't work as a 2-player duel (ffa only)
 *     control: 'tap' | 'mash' | 'hold', shown on the intro screen
 *     howto: 'One short sentence a kid can read.',
 *     maxTime: 30,                      safety limit in seconds
 *     pressSound: 'tick',               (optional) sound played instantly on YOUR computer when you press
 *
 *     init(ctx) → st      ctx = { n, players: [{ name, avatar, color }], mode: 'ffa'|'duel'|'coop'|'solo', boss: bool }
 *                         The framework adds st.t (seconds since start) and st.fx (sound events).
 *     input(st, slot, down)   player number `slot` (0..n-1) pressed (down=true) or released (down=false)
 *     tick(st, dt)        move the game forward dt seconds (st.t is already updated). Set st.over = true to end.
 *     result(st) → ffa:  { scores: [n numbers, higher is better], labels: ['12 pts', ...] }
 *                  coop: { win: true/false, text: 'You did it!' }
 *     draw(g, st, v)      draw on a 960 × 540 canvas context `g`.
 *                         v = { t, n, players, keys, local, W, H }
 *                           v.t     = smooth time to draw with (use it instead of st.t for moving things)
 *                           v.keys  = key label per slot on THIS computer ('Q', 'Space'...) or null if remote
 *                           v.local = an object you may use to remember things between frames on this computer
 *     bot(st, slot) → bool    (optional) should a PERFECT computer player hold the button right now? Used by the
 *                             🤖 CPU island buddies, for testing, and when someone's computer disconnects. game.js adds
 *                             human-like reaction lag and mistakes on top (BOT_SKILL). Without it the bot presses randomly.
 *     soloGoal: 'Score 15 points!'  (ffa only) the target when ONE player is alone on the island (no buddies)
 *     soloWin(st) → bool            (ffa only) did the solo player reach soloGoal? (ctx.mode is 'solo' then)
 *
 *     --- 3D (optional, recommended) ---------------------------------------------------------------------
 *     build3d(V, st, v)   build the 3D scene ONCE when the mini-game opens: V.env('beach', {...}) for sky/sea/sand,
 *                         V.cam(...) for the camera, V.char(slot) for each player's 3D character, V.model('palm')
 *                         for island props. Keep what you need later in V.my (V.my.boat = ...).
 *     draw3d(V, st, v)    every frame: move things in V.my from the state (never change st), and fill the HUD
 *                         (V.hud.timer / tag / meter / score), labels (V.label, V.keycap) and effects (V.sparks, V.pop).
 *                         The toolkit V is documented at the top of minigames/stage3d.js.
 *                         With draw3d the game is drawn in 3D on the island's own renderer. Without it, or when this
 *                         computer has no 3D (no WebGL, or the page was opened from a file), or if draw3d throws an
 *                         error, the 2D draw() above is used instead, so ALWAYS keep a working draw().
 *   });
 *
 * HELPERS
 *   MG.sfx(st, 'coin')   play a sound on every computer: any FX sound (click pop step dice coin pay buy card bad
 *                        whoosh win) or one of MG.SOUNDS below (squawk, boing, splash, giggle, note, honk, drum, tick, pump)
 *   MG.pp(x)             ping-pong 0→1→0→1... (great for meters)
 *   MG.D.*               drawing helpers: emoji, text, rrect, bg, avatar, bar
 */
(function () {
  const list = [];
  const byId = {};

  window.MiniGames = {
    list, byId,
    register(def) {
      if (!def || !def.id || byId[def.id]) { console.warn('[minigames] bad or duplicate mini-game', def && def.id); return; }
      def.maxTime = def.maxTime || 40;
      def.duel = def.kind === 'ffa' && def.duel !== false;
      list.push(def);
      byId[def.id] = def;
    },
    // games for the end-of-round slot (no boss-only games)
    roundPool() { return list.filter(d => !d.boss); },
    duelPool() { return list.filter(d => d.duel); },
  };

  const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  const TEXT_FONT = 'Fredoka, "Segoe UI Rounded", "Segoe UI", sans-serif';

  const D = {
    emoji(g, e, x, y, size, rot = 0, alpha = 1) {
      g.save();
      g.globalAlpha = alpha;
      g.translate(x, y);
      if (rot) g.rotate(rot);
      g.font = `${size}px ${EMOJI_FONT}`;
      g.fillStyle = '#000';   // color emoji still take the fill's transparency, so keep it opaque
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(e, 0, size * 0.06);
      g.restore();
    },
    text(g, s, x, y, size, color = '#23304a', align = 'center', stroke = null, weight = 700) {
      g.save();
      g.font = `${weight} ${size}px ${TEXT_FONT}`;
      g.textAlign = align; g.textBaseline = 'middle';
      if (stroke) { g.lineJoin = 'round'; g.lineWidth = Math.max(3, size / 6); g.strokeStyle = stroke; g.strokeText(s, x, y); }
      g.fillStyle = color;
      g.fillText(s, x, y);
      g.restore();
    },
    rrect(g, x, y, w, h, r, fill, stroke, lw = 3) {
      g.beginPath();
      g.moveTo(x + r, y);
      g.arcTo(x + w, y, x + w, y + h, r);
      g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r);
      g.arcTo(x, y, x + w, y, r);
      g.closePath();
      if (fill) { g.fillStyle = fill; g.fill(); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
    },
    // vertical gradient background
    bg(g, top, bottom, W = 960, H = 540) {
      const gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, top); gr.addColorStop(1, bottom);
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    },
    // player avatar in a colored circle, optional key label underneath
    avatar(g, p, x, y, r, key, opts = {}) {
      g.save();
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = p.color; g.fill();
      g.lineWidth = Math.max(3, r * 0.12); g.strokeStyle = '#fff'; g.stroke();
      g.restore();
      D.emoji(g, p.avatar, x, y, r * 1.25, opts.rot || 0);
      if (key) {
        const w = Math.max(34, key.length * 11 + 18);
        D.rrect(g, x - w / 2, y + r + 6, w, 26, 8, '#fff', p.color, 3);
        D.text(g, key, x, y + r + 19.5, 15, '#23304a');
      }
    },
    bar(g, x, y, w, h, frac, color, back = 'rgba(255,255,255,.6)') {
      D.rrect(g, x, y, w, h, h / 2, back);
      if (frac > 0) D.rrect(g, x, y, Math.max(h, w * Math.min(1, frac)), h, h / 2, color);
    },
    lanes(n, top, bottom) {
      const h = (bottom - top) / n;
      return Array.from({ length: n }, (_, i) => ({ top: top + i * h, h, mid: top + i * h + h / 2 }));
    },
    cols(n, left, right) {
      const w = (right - left) / n;
      return Array.from({ length: n }, (_, i) => left + w * i + w / 2);
    },
  };

  // extra sounds for mini-games (built on FX.tone / FX.noise, no files needed)
  const SOUNDS = {
    squawk: () => { FX.tone(900, .12, 'sawtooth', .08, 0, 1500); FX.tone(1400, .18, 'sawtooth', .07, .12, 700); },
    boing:  () => FX.tone(220, .25, 'sine', .14, 0, 660),
    splash: () => FX.noise(.18, .06),
    giggle: () => [880, 1046, 880, 1175].forEach((f, i) => FX.tone(f, .07, 'triangle', .07, i * .07)),
    note:   () => { const f = [523, 587, 659, 784, 880][Math.random() * 5 | 0]; FX.tone(f, .35, 'sine', .1); },
    honk:   () => FX.tone(160, .22, 'square', .05, 0, 120),
    drum:   () => { FX.tone(140, .14, 'sine', .22, 0, 60); FX.noise(.05, .05); },
    tick:   () => FX.tone(760, .04, 'triangle', .06),
    pump:   () => FX.tone(300 + Math.random() * 80, .07, 'triangle', .07, 0, 520),
    beat:   () => FX.tone(110, .1, 'sine', .12, 0, 70),
    grumble:() => FX.tone(120, .3, 'sawtooth', .05, 0, 80),
  };

  window.MG = {
    D, SOUNDS,
    pp(x) { x = x % 2; if (x < 0) x += 2; return x < 1 ? x : 2 - x; },
    sfx(st, name) {
      st.fxId = (st.fxId || 0) + 1;
      st.fx = st.fx || [];
      st.fx.push([st.fxId, name]);
      if (st.fx.length > 12) st.fx.shift();
    },
    play(name) {
      if (FX.isMuted && FX.isMuted()) return;
      try { if (SOUNDS[name]) SOUNDS[name](); else FX.play(name); } catch (e) { /* no audio */ }
    },
    rand: (a, b) => a + Math.random() * (b - a),
  };
})();
