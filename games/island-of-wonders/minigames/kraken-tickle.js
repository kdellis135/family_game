/* 🐙 TICKLE THE KRAKEN — BOSS (co-op). A tentacle pops up in front of you: tap to tickle it! Cheer up the Kraken together. */
(function () {
  const { D } = MG;
  const TIME = 26, UP = 1.25, PER = 10, MISS = 4;

  const nextSpawn = t => +(t + 0.5 + Math.random() * 1.5).toFixed(2);

  MiniGames.register({
    id: 'kraken-tickle', name: 'Tickle the Kraken', icon: '🐙', kind: 'coop', boss: true, control: 'tap', maxTime: TIME + 2,
    pressSound: 'tick',
    howto: 'When a tentacle pops up in front of YOU, tap your key to tickle it! Make the Kraken giggle!',

    init(ctx) {
      const n = ctx.n;
      const max = 5 * n * PER;
      return {
        n, grumpy: max, max, over: false, win: false,
        up: Array.from({ length: n }, (_, s) => 1 + s * 0.35 + Math.random() * 0.6),   // when the tentacle pops up
        tick: Array(n).fill(0),      // 1 = tickled this time
        tickT: Array(n).fill(-9), splashT: Array(n).fill(-9), tickles: Array(n).fill(0),
      };
    },

    input(st, s, down) {
      if (!down || st.over) return;
      const a = st.t - st.up[s];
      if (a >= 0 && a <= UP && !st.tick[s]) {
        st.tick[s] = 1; st.tickT[s] = st.t; st.tickles[s]++;
        st.grumpy = Math.max(0, st.grumpy - PER);
        MG.sfx(st, 'giggle');
        if (st.grumpy <= 0) { st.over = true; st.win = true; MG.sfx(st, 'win'); }
      } else if (a < 0 || a > UP) st.splashT[s] = st.t;
    },

    tick(st) {
      if (st.over) return;
      for (let s = 0; s < st.n; s++) {
        if (st.t > st.up[s] + UP + (st.tick[s] ? 0.3 : 0)) {
          if (!st.tick[s]) { st.grumpy = Math.min(st.max, st.grumpy + MISS); MG.sfx(st, 'grumble'); }
          st.tick[s] = 0;
          st.up[s] = nextSpawn(st.t);
        }
      }
      if (st.t >= TIME) { st.over = true; st.win = false; }
    },

    result(st) {
      const pct = Math.round((1 - st.grumpy / st.max) * 100);
      return st.win ? { win: true, text: 'The Kraken is giggling! 🐙💕' } : { win: false, text: `The Kraken is ${pct}% happier. Almost!` };
    },

    bot(st, s) {
      const a = st.t - st.up[s];
      return a > 0.25 + s * 0.1 && a < UP && !st.tick[s];
    },

    // ---------------------------------------------------------------- 3D: a moonlit sea, the big Kraken, a rowing boat per player, tentacles popping up
    build3d(V, st) {
      const T = V.THREE, my = V.my, n = st.n;
      my.E = V.env('night', { sea: true, shoreZ: 30, seaFront: true, shadowBox: 11, glint: .55 });
      V.cam([0, 4.6, 13.8], [0, 1.9, -2], 40);
      // the Kraken: a big round head, eyes, brows, a mouth that turns from frown to smile, blushing cheeks
      const K = new T.Group(); K.position.set(0, -.6, -9); V.root.add(K); my.K = K;
      my.kMat = new T.MeshPhongMaterial({ color: '#7a4fd6', shininess: 60, specular: '#6a5a9a' });
      const head = new T.Mesh(new T.SphereGeometry(2.7, 40, 28), my.kMat); head.scale.set(1, 1.22, .95); head.position.y = 2.6; head.castShadow = true; K.add(head);
      const spotM = new T.MeshPhongMaterial({ color: '#b48aff', shininess: 40 });
      [[-1.5, 4.6, 1.6, .38], [1.7, 4.2, 1.7, .3], [-.4, 5.3, 1.4, .26], [2.1, 3.1, 1.9, .22], [-2.2, 3.3, 1.7, .24]].forEach(([x, y, z, r]) => { const s = new T.Mesh(new T.SphereGeometry(r, 14, 10), spotM); s.position.set(x, y, z); s.scale.z = .4; K.add(s); });
      const white = V.mat('#ffffff', { phong: true }), black = V.mat('#1b1430', { phong: true, shine: 120, spec: '#ffffff' });
      my.eyes = [-1, 1].map(sx => {
        const e = new T.Group(); e.position.set(sx * .95, 3.1, 2.25); K.add(e);
        const ball = new T.Mesh(new T.SphereGeometry(.62, 24, 18), white); ball.scale.z = .6; e.add(ball);
        const pupil = new T.Mesh(new T.SphereGeometry(.3, 18, 12), black); pupil.position.z = .3; pupil.scale.z = .5; e.add(pupil);
        const shine = new T.Mesh(new T.SphereGeometry(.09, 8, 6), white); shine.position.set(.1, .12, .46); e.add(shine);
        const brow = new T.Mesh(V.box(.95, .2, .2, .08), V.mat('#4a2a8a')); brow.position.set(sx * .95, 3.95, 2.3); K.add(brow);
        return { e, pupil, brow, sx };
      });
      my.mouth = new T.Mesh(new T.TorusGeometry(.75, .13, 10, 24, Math.PI), V.mat('#3a1450')); my.mouth.position.set(0, 1.95, 2.45); K.add(my.mouth);
      my.cheeks = [-1, 1].map(sx => { const c = new T.Mesh(new T.SphereGeometry(.42, 14, 10), new T.MeshBasicMaterial({ color: '#ff7ab8', transparent: true, opacity: 0 })); c.position.set(sx * 1.75, 2.35, 2.05); c.scale.set(1, .6, .3); K.add(c); return c; });
      my.kGlow = V.glow('#9b59d0', 14, .35); my.kGlow.position.set(0, 3, -11); V.root.add(my.kGlow);
      // big lazy tentacles around the Kraken (decoration)
      my.segGeo = new T.SphereGeometry(1, 14, 10);
      const tent = (x, z, len, color) => { const g = new T.Group(); g.position.set(x, -.5, z); V.root.add(g); const segs = []; for (let k = 0; k < 12; k++) { const m = new T.Mesh(my.segGeo, color); m.castShadow = true; g.add(m); segs.push(m); } return { g, segs, len }; };
      my.deco = [tent(-5.6, -8.6, 5, my.kMat), tent(5.8, -8.8, 5.4, my.kMat), tent(-9.5, -7.5, 3.6, my.kMat), tent(9.8, -7.8, 3.8, my.kMat)];
      // a boat per player, and the tentacle that pops up in front of it
      const gap = n <= 2 ? 4.6 : n === 3 ? 3.9 : 3.15;
      my.x = i => (i - (n - 1) / 2) * gap;
      my.B = Array.from({ length: n }, (_, i) => {
        const x = my.x(i), bz = 3.2;
        const boat = new T.Group(); boat.position.set(x, 0, bz); V.root.add(boat);
        V.model('boat-row', { h: .9, y: -.35, ry: Math.PI / 2, parent: boat });
        const A = V.char(i, { base: 'sit', anim: 'sit', ring: false, scale: .9 }); A.g.position.set(0, -.05, .1); boat.add(A.g);
        const tm = new T.MeshPhongMaterial({ color: '#b07ae8', emissive: '#4a2080', emissiveIntensity: .5, shininess: 60 });
        const tt = tent(x, .2, 3.4, tm); tt.mat = tm;
        const ring = new T.Mesh(new T.TorusGeometry(.62, .07, 8, 32).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color: V.players[i].color })); ring.position.set(x, -.12, .2); V.root.add(ring); tt.ring = ring;
        const cups = new T.MeshBasicMaterial({ color: '#f3d6ff' });
        tt.segs.forEach((m, k) => { if (k % 2 && k < 10) { const c = new T.Mesh(my.segGeo, cups); c.scale.setScalar(.28); c.position.set(0, 0, .85); m.add(c); } });
        return { x, bz, boat, A, tt, tick: 0, sp: -9, h: 0 };
      });
      my.lastTick = st.tickles.slice(); my.lastSplash = st.splashT.slice();
    },

    draw3d(V, st, v) {
      const T = V.THREE, my = V.my, t = v.t;
      const mood = 1 - st.grumpy / st.max;
      V.hud.timer(TIME - t);
      V.hud.tag('TEAM BOSS', '#ffcc3d');
      V.hud.meter({ icon: '😠', end: '😆', frac: mood, color: '#ff70cf', label: Math.round(mood * 100) + '%' });
      // a chain of spheres along a wiggly curve (k = 0 at the water, 1 at the tip)
      const pose = (tt, h, wig, sp, curl) => {
        tt.segs.forEach((m, k) => {
          const f = k / (tt.segs.length - 1), y = f * tt.len * h;
          const r = (.48 - f * .34) * Math.min(1, h * 2.5 + .2);
          m.position.set(Math.sin(V.time * sp + f * 3 + wig) * .45 * f * f + curl * f * f * f, y, Math.cos(V.time * sp * .8 + f * 2) * .2 * f);
          m.scale.setScalar(Math.max(.01, r));
          m.visible = h > .02;
        });
      };
      my.deco.forEach((d, k) => pose(d, 1 + Math.sin(V.time * .7 + k) * .08, k, 1.1, (k % 2 ? 1 : -1) * 1.2));
      // the Kraken's face follows its mood
      const K = my.K;
      K.position.y = -.6 + Math.sin(V.time * 1.5) * .15 + (st.win ? Math.abs(Math.sin(V.time * 8)) * .4 : 0);
      K.rotation.z = Math.sin(V.time * .9) * .04 + (st.win ? Math.sin(V.time * 10) * .06 : 0);
      my.kMat.color.set('#7a4fd6').lerp(new T.Color('#ff8fd0'), mood * .65);
      my.kGlow.material.color.set(mood > .6 ? '#ff9fd8' : '#9b59d0');
      my.eyes.forEach(E => {
        E.brow.rotation.z = E.sx * (.45 - mood * .75); E.brow.position.y = 3.95 + mood * .25;
        E.pupil.position.x = Math.sin(V.time * .7) * .12; E.e.scale.y = mood > .8 ? .55 + .1 * Math.sin(V.time * 6) : 1;
      });
      my.mouth.rotation.z = mood > .5 ? Math.PI : 0;
      my.mouth.position.y = mood > .5 ? 2.15 : 1.75;
      my.mouth.scale.set(.7 + mood * .5, .7 + Math.abs(mood - .5), 1);
      my.cheeks.forEach(c => { c.material.opacity = Math.max(0, mood - .35) * 1.2; });
      if (t - Math.max(...st.tickT) < .05 && V.time - (my.hee || 0) > .5) { my.hee = V.time; V.pop('hee hee!', [-3.6, 4.6, -7], { cls: 'great big' }); }
      // the tentacles in front of each boat
      my.B.forEach((B, s) => {
        const p = V.players[s], a = t - st.up[s];
        let h = 0;
        if (a >= 0) h = a < 0.2 ? a / 0.2 : a < UP ? 1 : Math.max(0, 1 - (a - UP) / 0.25);
        B.h = V.damp(B.h, h, 20);
        const tickled = !!st.tick[s];
        B.tt.mat.color.set(tickled ? '#ff9fd8' : '#b07ae8');
        B.tt.ring.visible = B.h > .05; B.tt.ring.scale.setScalar(.6 + B.h * .5);
        pose(B.tt, B.h, s * 2, tickled ? 9 : 3.5, 0);
        if (B.h > .3 && !B.up) { B.up = true; V.bits([B.x, .1, .2], { kind: 'drop', n: 12, colors: ['#ffffff', '#9fc8ff'], speed: 1.6, up: 3, life: .7, size: 1, floor: -.2 }); }
        if (B.h < .1) B.up = false;
        if (st.tickles[s] !== my.lastTick[s]) {
          my.lastTick[s] = st.tickles[s];
          const tip = [B.x, B.tt.len * .9, .2];
          for (let k = 0; k < 2; k++) {
            const hm = V.model('heart', { h: .5, x: B.x + (k - .5) * .6, y: 2.2 + Math.random() * .6, z: .4 });
            hm.material = my.heartMat || (my.heartMat = new T.MeshPhongMaterial({ vertexColors: true, emissive: '#ff3d8a', emissiveIntensity: .55, shininess: 90 }));
            hm.userData.t0 = V.time; hm.userData.y0 = hm.position.y; hm.userData.vx = (k - .5) * .8; (my.hearts = my.hearts || []).push(hm);
          }
          V.sparks(tip, { n: 16, color: ['#ff9fd8', '#ffffff'], speed: 3, up: 2, life: .7 });
          B.A.play('emote-yes', { once: true }); B.A.squash(.2);
        }
        if (st.splashT[s] !== my.lastSplash[s]) { my.lastSplash[s] = st.splashT[s]; V.bits([B.x, .1, 1.2], { kind: 'drop', n: 10, colors: ['#ffffff', '#9fc8ff'], speed: 2, up: 2.6, life: .6, size: 1, floor: -.2 }); V.pop('splash!', [B.x, 1.6, 1.2], { cls: 'bad small' }); }
        B.boat.position.y = Math.sin(V.time * 1.6 + s) * .06; B.boat.rotation.z = Math.sin(V.time * 1.3 + s * 2) * .05;
        V.label('tk' + s, `<span class="m3-chip pc" style="--pc:${p.color}"><span class="em">💕</span><b>${st.tickles[s]}</b>${V.kbd(s)}</span>`, [B.x, 0, B.bz + .6], { dy: 30 });
      });
      // floating hearts
      if (my.hearts) my.hearts = my.hearts.filter(hm => { const a = V.time - hm.userData.t0; if (a > 1.4) { V.root.remove(hm); return false; } hm.position.y = hm.userData.y0 + a * 2; hm.position.x += hm.userData.vx * V.dt; hm.rotation.y = a * 4; hm.scale.setScalar(hm.scale.x * (a > 1.1 ? .9 : 1)); return true; });
    },

    draw(g, st, v) {
      const t = v.t;
      const mood = 1 - st.grumpy / st.max;
      D.scene(g, 'night', t);
      // kraken
      const kx = 480, ky = 150 + Math.sin(t * 1.5) * 8;
      g.save(); g.globalAlpha = 1;
      D.glow(g, kx, ky, 170, mood > .6 ? '#ff9fd8' : '#9b59d0', .45);
      D.emoji(g, '🐙', kx, ky, 190 + (st.win ? Math.sin(t * 10) * 10 : 0), Math.sin(t) * 0.05);
      g.restore();
      D.emoji(g, mood > .8 ? '😆' : mood > .5 ? '🙂' : mood > .25 ? '😐' : '😠', kx + 95, ky - 60, 54);
      if (t - Math.max(...st.tickT) < 0.6) D.text(g, 'hee hee!', kx - 140, ky - 70, 34, '#ff9fd8', 'center', '#3b2a7a');
      // grumpy meter
      D.panel(g, 230, 10, 500, 38);
      D.bar(g, 280, 19, 436, 20, st.grumpy / st.max, '#ff5a6e');
      D.text(g, '😠', 255, 29, 22);
      D.timer(g, TIME - t, 890, 30);
      D.pill(g, 'TEAM BOSS', 86, 30, { size: 16, color: '#ffe27a' });
      D.sea(g, 300, t, { light: '#2f6fc0', deep: '#0f2a6a' });
      const xs = D.cols(st.n, 40, 920);
      xs.forEach((x, s) => {
        const p = v.players[s];
        const a = t - st.up[s];
        let h = 0;
        if (a >= 0) h = a < 0.2 ? a / 0.2 : a < UP ? 1 : Math.max(0, 1 - (a - UP) / 0.25);
        // tentacle
        if (h > 0) {
          const tickled = st.tick[s];
          const top = 330 - h * 130;
          g.strokeStyle = tickled ? '#ff9fd8' : '#9b59d0'; g.lineCap = 'round'; g.lineWidth = 30;
          g.beginPath(); g.moveTo(x, 345);
          g.quadraticCurveTo(x + Math.sin(t * 6 + s) * 30, (345 + top) / 2, x + Math.sin(t * 4 + s) * 14, top); g.stroke();
          for (let k = 0; k < 3; k++) { g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(x + 6 + Math.sin(t * 5 + k) * 6, top + 20 + k * 30 * h, 5, 0, Math.PI * 2); g.fill(); }
          if (tickled) { D.emoji(g, '💕', x + 20, top - 20 - (t - st.tickT[s]) * 40, 30); D.emoji(g, '😆', x, top - 4, 28); }
          else D.emoji(g, '👀', x, top - 4, 24);
        }
        if (t - st.splashT[s] < 0.3) D.emoji(g, '💦', x, 340, 34);
        // boat + player
        D.shadow(g, x, 478, 110, .35);
        D.sprite(g, 'boat-row', x, 448, 120);
        D.avatar(g, p, x, 420, 24, null);
        D.pill(g, `${st.tickles[s]} 💕`, x + 88, 452, { size: 16 });
        if (v.keys[s]) D.key(g, v.keys[s], x, 519, p.color);
      });
    },
  });
})();
