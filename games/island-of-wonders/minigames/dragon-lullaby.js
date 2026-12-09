/* 🐉 DRAGON LULLABY — BOSS (co-op timing). Tap when your moon is inside the star zone to sing a note. Put the dragon to sleep together! */
(function () {
  const { D } = MG;
  const TIME = 28, SPEED = 0.6, ZONE = 0.1, WAKE = 1.0, OOPS = 0.6;

  const pos = (st, s, t) => MG.pp((t + st.ph[s]) * SPEED * 2);

  MiniGames.register({
    id: 'dragon-lullaby', name: 'Dragon Lullaby', icon: '🐉', kind: 'coop', boss: true, control: 'tap', maxTime: TIME + 2,
    howto: 'Tap when your 🌙 moon is inside the ⭐ star zone to sing a note. Sing the dragon to sleep together!',

    init(ctx) {
      const n = ctx.n;
      return {
        n, sleep: 0, unit: 100 / (6 * n), over: false, win: false,
        ph: Array.from({ length: n }, () => Math.random() * 2),
        zone: Array.from({ length: n }, () => 0.25 + Math.random() * 0.5),
        noteT: Array(n).fill(-9), honkT: Array(n).fill(-9), notes: Array(n).fill(0), perfect: Array(n).fill(0),
      };
    },

    input(st, s, down) {
      if (!down || st.over || st.t - st.honkT[s] < OOPS) return;
      const d = Math.abs(pos(st, s, st.t) - st.zone[s]);
      if (d <= ZONE) {
        const perfect = d <= ZONE / 3;
        st.sleep = Math.min(100, st.sleep + st.unit * (perfect ? 1.5 : 1));
        st.noteT[s] = st.t; st.notes[s]++; st.perfect[s] = perfect ? 1 : 0;
        st.zone[s] = 0.15 + Math.random() * 0.7;
        MG.sfx(st, 'note');
        if (st.sleep >= 100) { st.over = true; st.win = true; MG.sfx(st, 'win'); }
      } else {
        st.honkT[s] = st.t;
        MG.sfx(st, 'honk');
      }
    },

    tick(st, dt) {
      if (st.over) return;
      st.sleep = Math.max(0, st.sleep - WAKE * dt);
      if (st.t >= TIME) { st.over = true; st.win = false; }
    },

    result(st) {
      return st.win ? { win: true, text: 'Zzzzz... The dragon is fast asleep! 🐉💤' } : { win: false, text: `The dragon is ${Math.round(st.sleep)}% sleepy. So close!` };
    },

    bot(st, s) {
      return st.t > 1 && Math.abs(pos(st, s, st.t) - st.zone[s]) < ZONE * (0.5 + s * 0.15);
    },

    // ---------------------------------------------------------------- 3D: the volcano at night, a chubby dragon, the family singing it to sleep
    build3d(V, st) {
      const T = V.THREE, my = V.my, n = st.n;
      my.E = V.env('volcano', { sand: true, groundColor: '#5a4448', sandSize: [90, 60], shoreZ: -40, shadowBox: 11 });
      V.cam([0, 3.6, 13.2], [0, 2.9, -2], 40);
      // the volcano: a big cone with glowing lava runs and a smoking crater
      const volc = new T.Mesh(new T.ConeGeometry(22, 14, 36, 1, true), V.mat('#3a2632')); volc.position.set(0, 6.4, -46); V.root.add(volc);
      const crater = V.glow('#ff7a2a', 18, .8); crater.position.set(0, 13.6, -45); V.root.add(crater); my.crater = crater;
      const lavaM = new T.MeshBasicMaterial({ color: '#ff8a2a', fog: false });
      [[-.6, 0], [.4, .25], [-.15, -.3], [.9, .1]].forEach(([a, b]) => {
        const pts = []; for (let k = 0; k <= 10; k++) { const f = k / 10, r = 1.5 + f * 18, ang = Math.PI / 2 + a * f + b; pts.push(new T.Vector3(Math.cos(ang) * r * .9, 13.3 - f * 13.3, -46 + Math.sin(ang) * r)); }
        V.root.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 30, .28, 5), lavaM));
      });
      my.smoke = Array.from({ length: 9 }, (_, k) => { const s = new T.Sprite(new T.SpriteMaterial({ map: my.E.sky && null, color: '#6a5a70', transparent: true, opacity: .5, depthWrite: false, fog: false })); s.userData.k = k; V.root.add(s); return s; });
      const sc = document.createElement('canvas'); sc.width = sc.height = 64; const sg = sc.getContext('2d'); const gr = sg.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64);
      const smokeTex = new T.CanvasTexture(sc); my.smoke.forEach(s => { s.material.map = smokeTex; });
      // rocks and lava pools
      V.scatter('rock-tall', [[-9.5, -5, 4.2, .3], [10, -4.5, 3.8, 2.2], [-13, -1, 3.2, 1.4], [13.5, 0, 3.4, 4]]);
      V.scatter('rock-b', [[-7, 2.6, 1, 0], [7.4, 3, 1.1, 2], [-5.5, -7, 1.4, 1], [6, -7.5, 1.6, 3]]);
      V.scatter('stone-tall', [[-11, 3, 2, .5], [11.4, 2, 2.2, 1.2]]);
      [[-6.5, -2, 1.4], [7.2, -1.2, 1.1], [-2.5, -9, 1.6], [4, -10, 1.2]].forEach(([x, z, r]) => {
        const pool = new T.Mesh(new T.CircleGeometry(r, 24).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#ff7a2a' })); pool.position.set(x, .02, z); V.root.add(pool);
        const gl = V.glow('#ff6a1a', r * 3.5, .45); gl.position.set(x, .4, z); V.root.add(gl);
      });
      const lavaLight = new T.PointLight('#ff6a2a', 10, 22, 1.4); lavaLight.position.set(0, 2.5, -4); V.root.add(lavaLight); my.lavaLight = lavaLight;
      // the dragon
      const D = new T.Group(); D.position.set(0, 0, -5.2); V.root.add(D); my.D = D;
      const body = V.mat('#e2532f', { phong: true, shine: 40 }), belly = V.mat('#ffd9a0', { phong: true }), horn = V.mat('#ffe27a', { phong: true, shine: 90 }), wingM = new T.MeshPhongMaterial({ color: '#b8341f', side: T.DoubleSide, shininess: 30 });
      const add = (parent, geo, m, p, s, r) => { const o = new T.Mesh(geo, m); o.position.set(...p); if (s) o.scale.set(...s); if (r) o.rotation.set(...r); o.castShadow = true; parent.add(o); return o; };
      const sph = new T.SphereGeometry(1, 28, 20);
      const torso = new T.Group(); D.add(torso); my.torso = torso;
      add(torso, sph, body, [0, 1.75, 0], [1.75, 1.55, 1.55]);
      add(torso, sph, belly, [0, 1.6, .95], [1.15, 1.15, .75]);
      add(torso, sph, body, [-1.25, .55, .3], [.6, .55, .75]); add(torso, sph, body, [1.25, .55, .3], [.6, .55, .75]);
      add(torso, sph, body, [-.75, .35, 1.25], [.35, .35, .45]); add(torso, sph, body, [.75, .35, 1.25], [.35, .35, .45]);
      // back spikes
      for (let k = 0; k < 4; k++) add(torso, new T.ConeGeometry(.22, .5, 6), horn, [0, 3.2 - k * .45, -.6 - k * .35], null, [-.6 - k * .2, 0, 0]);
      // tail: a chain that sways
      my.tail = Array.from({ length: 7 }, (_, k) => add(D, sph, body, [0, 0, 0], [.5 - k * .055, .5 - k * .055, .5 - k * .055]));
      my.tailTip = add(D, new T.ConeGeometry(.28, .6, 6), horn, [0, 0, 0]);
      // wings
      const ws = new T.Shape(); ws.moveTo(0, 0); ws.lineTo(2.6, 1.6); ws.quadraticCurveTo(2.4, .5, 2.9, -.2); ws.quadraticCurveTo(2.1, .1, 1.9, -.7); ws.quadraticCurveTo(1.3, -.3, 1.1, -1); ws.quadraticCurveTo(.6, -.4, 0, -.6); ws.lineTo(0, 0);
      const wg = new T.ShapeGeometry(ws);
      my.wings = [-1, 1].map(sx => { const p = new T.Group(); p.position.set(sx * .9, 2.6, -.7); torso.add(p); const w = new T.Mesh(wg, wingM); w.scale.set(sx, 1, 1); w.castShadow = true; p.add(w); p.userData.sx = sx; return p; });
      // head on a neck
      const neck = new T.Group(); neck.position.set(0, 3, .55); torso.add(neck); my.neck = neck;
      add(neck, sph, body, [0, .35, .1], [.55, .7, .55]);
      const head = new T.Group(); head.position.set(0, 1.05, .35); neck.add(head); my.head = head;
      add(head, sph, body, [0, 0, 0], [1.05, .9, .95]);
      add(head, V.box(1.1, .62, .9, .26), body, [0, -.22, .78]);
      add(head, sph, belly, [0, -.42, .85], [.5, .18, .45]);
      [-1, 1].forEach(sx => {
        add(head, new T.SphereGeometry(.07, 8, 6), V.mat('#5a1a10'), [sx * .2, -.08, 1.24]);
        add(head, new T.ConeGeometry(.16, .7, 8), horn, [sx * .5, .78, -.25], null, [-.5, 0, sx * -.35]);
        add(head, new T.ConeGeometry(.22, .45, 3), body, [sx * .95, .25, -.25], [1, 1, .4], [0, 0, sx * -1.2]);
      });
      my.eyes = [-1, 1].map(sx => {
        const e = new T.Group(); e.position.set(sx * .42, .22, .72); head.add(e);
        add(e, new T.SphereGeometry(.26, 18, 12), V.mat('#ffffff', { phong: true }), [0, 0, 0], [1, 1.1, .7]);
        const pup = add(e, new T.SphereGeometry(.14, 14, 10), V.mat('#1b1430', { phong: true, shine: 120, spec: '#ffffff' }), [0, -.02, .14], [1, 1.2, .6]);
        const lid = add(e, new T.SphereGeometry(.29, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), body, [0, 0, .01], [1, 1.15, .82]);
        return { e, pup, lid };
      });
      my.glow = V.glow('#ff7a3d', 10, .35); my.glow.position.set(0, 2.6, -6.2); V.root.add(my.glow);
      // the choir
      const gap = n <= 2 ? 3.6 : n === 3 ? 3.1 : 2.7;
      my.x = i => (i - (n - 1) / 2) * gap;
      my.A = Array.from({ length: n }, (_, i) => { const A = V.char(i); A.g.position.set(my.x(i), 0, 2.2); A.g.rotation.y = -my.x(i) * .04; V.root.add(A.g); return A; });
      my.notes = [];
      my.lastNote = st.noteT.slice(); my.lastHonk = st.honkT.slice();
    },

    draw3d(V, st, v) {
      const T = V.THREE, my = V.my, t = v.t, sl = st.sleep / 100;
      V.hud.timer(TIME - t);
      V.hud.tag('TEAM BOSS', '#ffcc3d');
      V.hud.meter({ icon: '😤', end: '😴', frac: sl, color: '#9a6bff', label: Math.round(sl * 100) + '%' });
      // volcano smoke + glow
      my.smoke.forEach(s => { const k = s.userData.k, a = ((V.time * .12 + k / 9) % 1); s.position.set(Math.sin(k * 2 + V.time * .2) * 2 + a * 4, 14 + a * 12, -45); s.scale.setScalar(5 + a * 12); s.material.opacity = .45 * (1 - a); });
      my.crater.material.opacity = .65 + Math.sin(V.time * 2) * .12;
      my.lavaLight.intensity = 9 + Math.sin(V.time * 3) * 1.2;
      // the dragon gets sleepier: slower breathing, head sinks, eyelids close, wings fold, colour cools
      const breathe = Math.sin(V.time * (2.2 - sl * 1.4));
      my.torso.scale.set(1 + breathe * .025, 1 + breathe * .035, 1 + breathe * .025);
      my.neck.rotation.x = V.damp(my.neck.rotation.x, sl * .55, 3);
      my.head.rotation.x = V.damp(my.head.rotation.x, sl * .35 + Math.sin(V.time * 1.1) * .05, 3);
      my.head.rotation.z = Math.sin(V.time * .7) * (.12 - sl * .1);
      const blink = Math.max(0, Math.sin(V.time * 1.3)) > .995 ? 1 : 0;
      my.eyes.forEach(E => { const close = Math.min(1, sl * 1.05 + blink); E.lid.rotation.x = -1.7 + close * 1.75; E.lid.visible = close > .05; E.pup.position.x = Math.sin(V.time * .8) * .05 * (1 - sl); });
      my.wings.forEach(w => { const sx = w.userData.sx; w.rotation.y = sx * (.5 - sl * .9 + Math.sin(V.time * (3 - sl * 2.5)) * (.35 - sl * .3)); w.rotation.z = sx * .2; });
      my.tail.forEach((m, k) => { const f = k / 6, sw = Math.sin(V.time * (1.8 - sl) - k * .5) * (.6 - sl * .4) * f; m.position.set(1.4 + k * .42 + sw * .3, .35 + Math.sin(f * 3) * .25, -.8 - k * .1 + sw); });
      const tl = my.tail[6].position; my.tailTip.position.set(tl.x + .4, tl.y, tl.z); my.tailTip.rotation.z = -Math.PI / 2;
      my.glow.material.color.set('#ff7a3d').lerp(new T.Color('#7a6cff'), sl);
      my.D.position.y = st.win ? Math.abs(Math.sin(V.time * 2)) * .05 : 0;
      // snoring z's once it is sleepy; grumpy smoke puffs when wide awake
      const nose = new T.Vector3(); my.head.localToWorld(nose.set(0, -.1, 1.3));
      if (sl > .3 && Math.random() < V.dt * (1 + sl * 2)) { const z = V.glyph('z', '#cfe6ff', .5 + sl * .5); z.position.copy(nose).add(new T.Vector3(.6, .6, 0)); z.userData.t0 = V.time; V.root.add(z); my.notes.push(z); }
      if (sl < .25 && Math.random() < V.dt * .8) V.sparks(nose, { n: 4, color: ['#ffb070', '#8a7a8a'], speed: .8, up: 1.2, gravity: -1, life: 1, size: .7 });
      // the choir: notes fly to the dragon, honks get a shake of the head
      for (let s = 0; s < st.n; s++) {
        const p = V.players[s], A = my.A[s];
        if (st.noteT[s] !== my.lastNote[s]) {
          my.lastNote[s] = st.noteT[s];
          const nt = V.glyph(Math.random() < .5 ? '♪' : '♫', p.color, .8); nt.position.set(my.x(s), 2.4, 2.2); nt.userData.from = nt.position.clone(); nt.userData.t0 = V.time; nt.userData.fly = true; V.root.add(nt); my.notes.push(nt);
          V.pop(st.perfect[s] ? 'Perfect!' : 'Nice!', [my.x(s), 2.6, 2.2], { cls: st.perfect[s] ? 'good' : 'great' });
          V.sparks([my.x(s), 1.6, 2.2], { n: 10, color: [p.color, '#ffffff'], speed: 2, up: 2, life: .6 });
          A.play('emote-yes', { once: true, speed: 1.3 }); A.squash(.18);
        }
        if (st.honkT[s] !== my.lastHonk[s]) { my.lastHonk[s] = st.honkT[s]; V.pop('honk!', [my.x(s), 2.4, 2.2], { cls: 'bad small' }); A.play('emote-no', { once: true, speed: 1.4 }); }
        // this player's timing bar: the moon slides, tap when it is in the star zone
        const z0 = st.zone[s], m = pos(st, s, t), honk = t - st.honkT[s] < OOPS;
        const html = `<div class="m3-lull" style="--pc:${p.color}"><b class="zone" style="left:${((z0 - ZONE) * 100).toFixed(1)}%;width:${(ZONE * 200).toFixed(1)}%"></b><b class="core" style="left:${((z0 - ZONE / 3) * 100).toFixed(1)}%;width:${(ZONE * 200 / 3).toFixed(1)}%"></b><span class="star em" style="left:${(z0 * 100).toFixed(1)}%">⭐</span><span class="moon em">🌙</span></div>${V.kbd(s)}`;
        const e = V.label('bar' + s, html, [my.x(s), 0, 2.2], { dy: 34, cls: 'm3-lullrow' });
        const mo = e.querySelector('.moon'); if (mo) { mo.style.left = (m * 100).toFixed(1) + '%'; mo.style.opacity = honk ? .35 : 1; }
      }
      // floating notes and z's
      my.notes = my.notes.filter(o => {
        const a = V.time - o.userData.t0;
        if (o.userData.fly) {
          const f = Math.min(1, a / 1.1), to = nose;
          o.position.lerpVectors(o.userData.from, to, f); o.position.y += Math.sin(f * Math.PI) * 1.5;
          o.material.opacity = f > .85 ? (1 - f) / .15 : 1;
          if (f >= 1) { V.root.remove(o); o.material.dispose(); V.sparks(to, { n: 6, color: '#cfe6ff', speed: 1.5, up: 1, life: .5 }); return false; }
          return true;
        }
        o.position.x += V.dt * .4; o.position.y += V.dt * .6; o.material.opacity = Math.max(0, 1 - a / 2.4);
        if (a > 2.4) { V.root.remove(o); o.material.dispose(); return false; }
        return true;
      });
    },

    draw(g, st, v) {
      const t = v.t;
      D.scene(g, 'volcano', t);
      for (let i = 0; i < 16; i++) D.sparkle(g, (i * 131) % 960, (i * 71) % 220, 3, '#ffffff', .3 + .5 * Math.sin(t * 2 + i));
      // dragon
      const sl = st.sleep / 100;
      const dx = 480, dy = 210 + Math.sin(t * (2 - sl * 1.5)) * 6;
      D.glow(g, dx, dy, 150, sl > .6 ? '#7a6cff' : '#ff7a3d', .4);
      D.emoji(g, '🐉', dx, dy, 170, sl * 0.35);
      D.emoji(g, sl > .8 ? '😴' : sl > .5 ? '😪' : sl > .2 ? '😑' : '😤', dx + 100, dy - 70, 50);
      for (let k = 0; k < Math.floor(sl * 4); k++) D.text(g, 'z', dx + 120 + k * 22 + Math.sin(t * 2 + k) * 4, dy - 100 - k * 22, 18 + k * 6, '#cfe6ff');
      // sleep meter
      D.panel(g, 230, 8, 500, 38);
      D.bar(g, 280, 17, 436, 20, sl, '#9a6bff');
      D.text(g, '💤', 255, 27, 22);
      D.timer(g, TIME - t, 890, 28);
      D.pill(g, 'TEAM BOSS', 86, 28, { size: 16, color: '#ffe27a' });
      D.panel(g, 20, 342, 920, 196, { bg: 'rgba(10,8,30,.55)', r: 22 });
      // bars
      const lanes = D.lanes(st.n, 350, 535);
      lanes.forEach((L, s) => {
        const p = v.players[s];
        const x0 = 150, w = 700, y = L.mid, h = Math.min(30, L.h * .5);
        D.avatar(g, p, 70, y, Math.min(22, L.h * .4), null);
        D.rrect(g, x0, y - h / 2, w, h, h / 2, 'rgba(255,255,255,.2)', 'rgba(255,255,255,.4)', 2);
        const z = st.zone[s];
        D.rrect(g, x0 + (z - ZONE) * w, y - h / 2, ZONE * 2 * w, h, h / 2, 'rgba(255,224,102,.8)');
        D.emoji(g, '⭐', x0 + z * w, y, h * .8);
        const honk = t - st.honkT[s] < OOPS;
        D.emoji(g, '🌙', x0 + pos(st, s, t) * w, y, h * 1.3, 0, honk ? .4 : 1);
        if (honk) D.text(g, 'honk!', x0 + pos(st, s, t) * w, y - h, 16, '#ffb0b0');
        const na = t - st.noteT[s];
        if (na < 1.2) D.emoji(g, '🎵', x0 + z * w + (dx - x0 - z * w) * na / 1.2, y - na / 1.2 * (y - dy), 28);
        if (na < 0.6) D.text(g, st.perfect[s] ? 'Perfect!' : 'Nice!', x0 + w + 40, y, 16, '#7dffb0');
        if (v.keys[s]) D.key(g, v.keys[s], 124, y, p.color);
      });
    },
  });
})();
