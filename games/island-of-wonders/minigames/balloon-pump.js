/* 🎈 BALLOON BONANZA — mash race. Pump your balloon until it POPS! Balloons slowly leak air. */
(function () {
  const { D } = MG;
  const TIME = 12, PUMP = 4, LEAK = 6, MIN_GAP = 0.055;

  MiniGames.register({
    id: 'balloon-pump', name: 'Balloon Bonanza', icon: '🎈', kind: 'ffa', control: 'mash', maxTime: TIME + 3,
    pressSound: 'pump',
    howto: 'Tap your key as FAST as you can to pump your balloon until it goes POP!',

    init(ctx) {
      const n = ctx.n;
      return { n, size: Array(n).fill(0), pop: Array(n).fill(null), last: Array(n).fill(-1), place: Array(n).fill(null), pops: 0, over: false };
    },

    input(st, s, down) {
      if (!down || st.pop[s] != null || st.t - st.last[s] < MIN_GAP) return;
      st.last[s] = st.t;
      st.size[s] = Math.min(100, st.size[s] + PUMP);
      if (st.size[s] >= 100) {
        st.pop[s] = +st.t.toFixed(2);
        st.place[s] = st.pops++;
        MG.sfx(st, 'pop'); MG.sfx(st, 'win');
      }
    },

    tick(st, dt) {
      for (let s = 0; s < st.n; s++) if (st.pop[s] == null) st.size[s] = Math.max(0, st.size[s] - LEAK * dt);
      if (st.t >= TIME || st.pop.every(p => p != null)) st.over = true;
    },

    result(st) {
      return {
        scores: st.size.map((z, i) => st.pop[i] != null ? 1000 - st.pop[i] : z),
        labels: st.size.map((z, i) => st.pop[i] != null ? `POP! ${st.pop[i].toFixed(1)}s` : `${Math.round(z)}% full`),
      };
    },

    soloGoal: 'Pump your balloon until it POPS before the time runs out!',
    soloWin: st => st.pop[0] != null,

    bot(st, s) { return (st.t * (6 + s)) % 1 < 0.5; },

    // ---------------------------------------------------------------- 3D: a row of pumps on the beach, balloons swelling up
    build3d(V, st) {
      const T = V.THREE, my = V.my, n = st.n;
      V.env('beach', { sea: true, sand: true, shoreZ: -5, shadowBox: 10 });
      V.cam([0, 3.3, 13], [0, 2.7, -1], 40);
      V.scatter('palm', [[-9.5, -2.5, 6.5, .3], [10.2, -1.5, 5.8, 2.4], [-12, 1.5, 5.4, 1]]);
      V.scatter('palm-bend', [[8.4, -4, 6, 3.6], [-7.6, -4.6, 5.5, .2]]);
      V.scatter('rocks-sand', [[-8.2, 2.5, .9, 0], [9, 3, .8, 2], [6.5, -4.2, .7, 1]]);
      V.model('chest', { h: .8, x: -7.2, z: 3.2, ry: .6 });
      V.model('barrel', { h: 1, x: 7.6, z: 1.2, ry: .3 });
      V.model('ship-pirate', { h: 7, x: -26, z: -48, ry: 1.2 });
      V.model('ship-small', { h: 3.2, x: 18, z: -30, ry: -.7 });
      const gap = n <= 2 ? 3.8 : n === 3 ? 3.2 : 2.7;
      my.x = i => (i - (n - 1) / 2) * gap;
      const metal = V.mat('#c4cde4', { phong: true, shine: 90, spec: '#ffffff' }), dark = V.mat('#4a5677', { phong: true });
      my.P = Array.from({ length: n }, (_, i) => {
        const p = V.players[i], x = my.x(i), z = 1.4;
        const A = V.char(i); A.g.position.set(x - .45, 0, z); A.g.rotation.y = .35; V.root.add(A.g);
        // the pump: base plate, barrel, handle (moves), grip in the player's colour
        const pump = new T.Group(); pump.position.set(x + .55, 0, z + .35); V.root.add(pump);
        const base = new T.Mesh(V.box(.7, .1, .5, .04), dark); base.position.y = .05; base.castShadow = true; pump.add(base);
        const body = new T.Mesh(new T.CylinderGeometry(.16, .18, 1, 16), metal); body.position.y = .6; body.castShadow = true; pump.add(body);
        const cap = new T.Mesh(new T.CylinderGeometry(.19, .19, .08, 16), dark); cap.position.y = 1.12; pump.add(cap);
        const handle = new T.Group(); pump.add(handle);
        const rod = new T.Mesh(new T.CylinderGeometry(.04, .04, .7, 8), metal); rod.position.y = 1.3; handle.add(rod);
        const grip = new T.Mesh(V.box(.62, .13, .16, .06), V.mat(p.color, { phong: true, shine: 60 })); grip.position.y = 1.66; grip.castShadow = true; handle.add(grip);
        // balloon + knot + hose
        const bm = new T.MeshPhongMaterial({ color: p.color, shininess: 110, specular: '#ffffff', emissive: p.color, emissiveIntensity: .12 });
        const balloon = new T.Mesh(new T.SphereGeometry(1, 32, 24), bm); balloon.castShadow = true; V.root.add(balloon);
        const knot = new T.Mesh(new T.ConeGeometry(.09, .16, 10), bm); V.root.add(knot);
        const hl = new T.Mesh(new T.SphereGeometry(1, 12, 8), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .55 })); V.root.add(hl);
        const hoseMat = V.mat('#2f3a58');
        return { A, pump, handle, balloon, knot, hl, bm, hoseMat, hose: null, x, z, lastP: -1, popped: false, wob: 0, size: 0 };
      });
    },

    draw3d(V, st, v) {
      const T = V.THREE, my = V.my, t = v.t;
      V.hud.timer(TIME - t);
      for (let i = 0; i < st.n; i++) {
        const P = my.P[i], p = V.players[i], z = st.size[i], popped = st.pop[i] != null;
        // smooth size (the host sends ~20 updates a second)
        P.size = V.damp(P.size, z, 18);
        const pressed = st.last[i] >= 0 && t - st.last[i] < 0.09;
        P.handle.position.y = V.damp(P.handle.position.y, pressed ? -.32 : 0, 30);
        if (st.last[i] !== P.lastP && st.last[i] >= 0) {
          P.lastP = st.last[i]; P.wob = 1; P.A.play('interact-right', { once: true, speed: 2.2, restart: true }); P.A.squash(-.12);
          if (Math.random() < .5) V.sparks([P.x + .55, 1.2, P.z + .35], { n: 3, color: '#ffffff', speed: 1.5, up: 1.5, life: .4, size: .35 });
        }
        P.wob = Math.max(0, P.wob - V.dt * 4);
        const r = .28 + P.size * .0115;
        const hot = !popped && z > 70;
        const jit = hot ? (z - 70) / 30 * .05 : 0;
        const bx = P.x + .2 + Math.sin(V.time * 1.6 + i) * .12 + (Math.random() - .5) * jit, by = 2.15 + P.size * .019 + r + Math.sin(V.time * 2.1 + i) * .05;
        const bz = P.z - .15;
        const pulse = 1 + P.wob * .07;
        P.balloon.position.set(bx, by, bz); P.balloon.scale.set(r * .92 * pulse, r * 1.05 / pulse, r * .92 * pulse);
        P.balloon.rotation.z = Math.sin(V.time * 1.3 + i) * .08;
        P.knot.position.set(bx, by - r * 1.05 - .05, bz); P.knot.rotation.x = Math.PI;
        P.hl.position.set(bx - r * .35, by + r * .45, bz + r * .6); P.hl.scale.set(r * .16, r * .26, r * .1); P.hl.rotation.z = .5;
        P.bm.emissive.set(hot ? '#ff3040' : p.color); P.bm.emissiveIntensity = hot ? .15 + .25 * (.5 + .5 * Math.sin(V.time * 18)) : .12;
        // the hose from the pump to the balloon
        if (!popped) {
          const a = new T.Vector3(P.x + .72, .5, P.z + .35), b = new T.Vector3(bx, by - r * 1.05 - .12, bz);
          const mid = new T.Vector3((a.x + b.x) / 2 + .4, Math.min(a.y, b.y) + .1, a.z + .3);
          const key = [b.x, b.y].map(q => q.toFixed(2)).join();
          if (P.hoseKey !== key) {
            P.hoseKey = key;
            if (P.hose) { V.root.remove(P.hose); P.hose.geometry.dispose(); }
            P.hose = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([a, mid, b]), 20, .035, 6), P.hoseMat); V.root.add(P.hose);
          }
        }
        if (popped && !P.popped) {
          P.popped = true;
          const at = new T.Vector3(bx, by, bz);
          V.bits(at, { n: 36, colors: [p.color, '#ffffff', '#ffcc3d'], speed: 4.5, up: 4, life: 1.8 });
          V.sparks(at, { n: 26, color: ['#ffffff', p.color], speed: 6, up: 1, gravity: 0, life: .6, size: .9 });
          V.wave(at, p.color, { size: 5, vertical: true, life: .5 });
          V.shake(.35);
          P.A.play('jump', { once: true, speed: 1.2 });
          setTimeout(() => P.A.play('emote-yes'), 450);
        }
        P.balloon.visible = P.knot.visible = P.hl.visible = !popped;
        if (P.hose) P.hose.visible = !popped;
        if (popped) V.label('place' + i, `<span class="m3-chip pc big" style="--pc:${p.color}"><b>${['1st!', '2nd!', '3rd!', '4th!'][st.place[i]]}</b></span>`, [P.x, 3.1, P.z]);
        else if (hot) V.label('place' + i, '<span class="em" style="font-size:1.8em">😬</span>', [bx + r * .9, by + r * .7, bz]);
        const pct = popped ? 'POP!' : Math.round(z) + '%';
        V.label('pct' + i, `<span class="m3-chip pc" style="--pc:${p.color}"><b>${pct}</b></span>`, [P.x + (V.keys[i] ? .5 : 0), 0, P.z], { dy: 32 });
        V.keycap(i, [P.x - .65, 0, P.z], { dy: 32 });
      }
    },

    draw(g, st, v) {
      const t = v.t;
      D.scene(g, 'beach', t);
      const left = Math.max(0, TIME - t);
      D.timer(g, left, 480, 26);

      const xs = D.cols(st.n, 40, 920);
      xs.forEach((x, i) => {
        const p = v.players[i];
        const z = st.size[i];
        const popped = st.pop[i] != null;
        const r = 26 + z * 0.95;
        const by = 400 - 40 - z * 1.5;
        // string
        g.strokeStyle = '#555'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x, 420); g.quadraticCurveTo(x + Math.sin(t * 3 + i) * 12, (420 + by + r) / 2, x, by + r); g.stroke();
        if (!popped) {
          g.save();
          const bg = g.createRadialGradient(x - r * .35, by - r * .45, r * .1, x, by, r * 1.05);
          bg.addColorStop(0, '#ffffff'); bg.addColorStop(.18, p.color); bg.addColorStop(1, 'rgba(0,0,40,.55)');
          g.beginPath(); g.ellipse(x, by, r * 0.9, r, 0, 0, Math.PI * 2);
          g.fillStyle = p.color; g.fill(); g.globalAlpha = .55; g.fillStyle = bg; g.fill(); g.globalAlpha = 1;
          g.beginPath(); g.moveTo(x - 7, by + r + 8); g.lineTo(x + 7, by + r + 8); g.lineTo(x, by + r - 2); g.closePath(); g.fillStyle = p.color; g.fill();
          g.beginPath(); g.ellipse(x - r * .35, by - r * .4, r * .16, r * .26, -0.5, 0, Math.PI * 2);
          g.fillStyle = 'rgba(255,255,255,.7)'; g.fill();
          g.restore();
          if (z > 70) D.glow(g, x, by, r * 1.4, '#ff5a6e', Math.min(.5, (z - 70) / 40));
          if (z > 80) D.emoji(g, '😬', x, by, r * 0.6);
        } else {
          const since = t - st.pop[i];
          if (since < 0.6) D.emoji(g, '💥', x, by, 120 + since * 120);
          D.emoji(g, '🎉', x, 160 + Math.sin(t * 4) * 6, 70);
          D.text(g, ['1st!', '2nd!', '3rd!', '4th!'][st.place[i]], x, 230, 34, '#ffffff', 'center', p.color);
        }
        // pump
        D.shadow(g, x, 462, 70, .3);
        const pg = g.createLinearGradient(x - 18, 0, x + 18, 0); pg.addColorStop(0, '#6b7899'); pg.addColorStop(.4, '#c9d2ea'); pg.addColorStop(1, '#5b6888');
        D.rrect(g, x - 18, 410, 36, 50, 8, pg);
        const pressed = st.last[i] >= 0 && st.t - st.last[i] < 0.08;
        D.rrect(g, x - 4, 380 + (pressed ? 14 : 0), 8, 32, 4, '#4a5677');
        D.rrect(g, x - 26, 376 + (pressed ? 14 : 0), 52, 10, 5, p.color);
        D.avatar(g, p, x, 485, 26, null);
        if (v.keys[i]) D.key(g, v.keys[i], x, 524, p.color);
      });
    },
  });
})();
