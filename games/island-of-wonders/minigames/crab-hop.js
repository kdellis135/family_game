/* 🦀 CRAB HOP — one-button runner. Tap to jump over the crabs! Everyone gets the same crabs, so it's fair. */
(function () {
  const { D } = MG;
  const RUN_X = 170, START_X = 1000, V0 = 560, GRAV = 1900;
  const AIR = 2 * V0 / GRAV;            // seconds in the air
  const TIME = 22, STUN = 0.7;

  function height(jt, t) {
    if (jt == null) return 0;
    const a = t - jt;
    if (a < 0 || a > AIR) return 0;
    return V0 * a - GRAV * a * a / 2;
  }

  MiniGames.register({
    id: 'crab-hop', name: 'Crab Hop', icon: '🦀', kind: 'ffa', control: 'tap', maxTime: TIME + 2,
    pressSound: 'boing',
    howto: 'Tap your key to JUMP over the crabs. Each crab you hop over = 1 point!',

    init(ctx) {
      const n = ctx.n;
      const crabs = [];
      let t = 1.2;
      while (t < TIME - 3.5) {
        const sp = 290 + t * 7;
        crabs.push([+t.toFixed(2), Math.round(sp), Math.random() < 0.2 ? 1 : 0]);   // [spawn time, speed, big?]
        t += 0.8 + Math.random() * 1.1;
      }
      return {
        n, crabs,
        jump: Array(n).fill(null), stun: Array(n).fill(0),
        res: Array.from({ length: n }, () => Array(crabs.length).fill(0)),   // 0 = coming, 1 = hopped, 2 = bonk
        score: Array(n).fill(0), over: false,
      };
    },

    input(st, s, down) {
      if (!down) return;
      if (st.jump[s] != null && st.t - st.jump[s] < AIR) return;
      if (st.t < st.stun[s]) return;
      st.jump[s] = st.t;
    },

    tick(st) {
      for (let s = 0; s < st.n; s++) {
        if (st.jump[s] != null && st.t - st.jump[s] >= AIR) st.jump[s] = null;
        st.crabs.forEach((c, i) => {
          if (st.res[s][i]) return;
          const x = START_X - (st.t - c[0]) * c[1];
          const w = c[2] ? 40 : 30;
          if (x < RUN_X - w) { st.res[s][i] = 1; st.score[s]++; return; }
          if (Math.abs(x - RUN_X) < w && height(st.jump[s], st.t) < (c[2] ? 38 : 28)) {
            st.res[s][i] = 2; st.stun[s] = st.t + STUN; st.jump[s] = null;
            MG.sfx(st, 'bad');
          }
        });
      }
      if (st.t >= TIME) st.over = true;
    },

    result(st) { return { scores: st.score.slice(), labels: st.score.map(s => `${s} hops`) }; },

    soloGoal: 'Hop over 7 out of every 10 crabs!',
    soloWin: st => st.score[0] >= Math.ceil(st.crabs.length * 0.7),

    bot(st, s) {
      return st.crabs.some((c, i) => {
        if (st.res[s][i]) return false;
        const x = START_X - (st.t - c[0]) * c[1];
        return x - RUN_X > 62 && x - RUN_X < 62 + c[1] * 0.1;
      });
    },

    // ---------------------------------------------------------------- 3D: one sandy running lane per player, crabs scuttle in from the right
    build3d(V, st) {
      const T = V.THREE, my = V.my, n = st.n;
      const gap = n === 1 ? 0 : n === 2 ? 3.3 : n === 3 ? 3 : 2.75;
      my.lz = i => (i - (n - 1) / 2) * gap;
      my.wx = px => (px - 400) / 64;                       // 960 px → 16.5 world units
      const back = my.lz(0) - 2.4;
      V.env('beach', { sea: true, sand: true, shoreZ: back - 2.6, sandSize: [90, 40], shadowBox: 13 });
      const span = n * gap;
      if (n === 1) V.cam([-.6, 3.6, 11.5], [-.6, 1.3, -3], 38);          // alone: a lower camera, the lane in the bottom third
      else V.cam([-.6, 4.4 + span * .56, 9.6 + span * .6], [-.6, .4, -.3 - span * .07], 36);
      // lanes: a smooth, slightly darker track per player with rope edges
      const track = V.mat('#e9cf98'), rope = V.mat('#b98b52');
      for (let i = 0; i < n; i++) {
        const z = my.lz(i);
        const m = new T.Mesh(new T.PlaneGeometry(26, 1.7).rotateX(-Math.PI / 2), track); m.position.set(0, .01, z); m.receiveShadow = true; V.root.add(m);
        for (const dz of [-.95, .95]) { const r = new T.Mesh(new T.CylinderGeometry(.05, .05, 26, 6), rope); r.rotation.z = Math.PI / 2; r.position.set(0, .09, z + dz); V.root.add(r); }
      }
      // the crab: one merged mesh (body, claws, eyes, legs)
      const parts = (big) => {
        const c = big ? '#d8352b' : '#ff6a3d', d = big ? '#a8231c' : '#e0502a';
        const P = [
          { g: new T.SphereGeometry(.42, 16, 12), c, p: [0, .34, 0], s: [1.15, .62, .85] },
          { g: new T.SphereGeometry(.17, 10, 8), c: d, p: [-.6, .42, .28], s: [1, .8, .9] }, { g: new T.SphereGeometry(.17, 10, 8), c: d, p: [.6, .42, .28], s: [1, .8, .9] },
          { g: new T.ConeGeometry(.08, .22, 8), c: d, p: [-.7, .56, .32], r: [0, 0, .5] }, { g: new T.ConeGeometry(.08, .22, 8), c: d, p: [.7, .56, .32], r: [0, 0, -.5] },
          { g: new T.CylinderGeometry(.03, .03, .26, 6), c: d, p: [-.15, .7, .18] }, { g: new T.CylinderGeometry(.03, .03, .26, 6), c: d, p: [.15, .7, .18] },
          { g: new T.SphereGeometry(.09, 10, 8), c: '#ffffff', p: [-.15, .86, .2] }, { g: new T.SphereGeometry(.09, 10, 8), c: '#ffffff', p: [.15, .86, .2] },
          { g: new T.SphereGeometry(.045, 8, 6), c: '#1b1530', p: [-.15, .87, .28] }, { g: new T.SphereGeometry(.045, 8, 6), c: '#1b1530', p: [.15, .87, .28] },
        ];
        for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) P.push({ g: new T.CylinderGeometry(.035, .03, .42, 5), c: d, p: [sx * .45, .2, -.18 + k * .18], r: [0, 0, sx * 1.0] });
        return P;
      };
      my.crabGeo = [V.merge(parts(false), 'crab'), V.merge(parts(true), 'crab-big')];
      my.crabMat = V.mat('#ffffff', { vc: true, phong: true, shine: 40 });
      my.crabFade = V.mat('#ffffff', { vc: true, opacity: .45 });
      my.lanes = Array.from({ length: n }, (_, i) => {
        const z = my.lz(i);
        const A = V.char(i); A.g.position.set(my.wx(RUN_X), 0, z); A.g.rotation.y = Math.PI / 2; A.play('sprint'); V.root.add(A.g);
        const dz = new T.Group(); for (let k = 0; k < 3; k++) { const s = V.star('#ffd84a', .24); s.position.set(Math.cos(k * 2.1) * .42, 0, Math.sin(k * 2.1) * .42); dz.add(s); } dz.position.y = 1.95; dz.visible = false; A.g.add(dz);
        const pool = [];
        return { A, z, dz, pool, res: [], stun: false };
      });
      // things that scroll past (they make the run feel fast): shells and starfish on the track, palms at the back
      const r = V.rand(4);
      my.deco = [];
      const shell = V.merge([{ g: new T.ConeGeometry(.16, .3, 7), c: '#fff1e0', r: [Math.PI / 2, 0, 0], p: [0, .08, 0] }, { g: new T.SphereGeometry(.12, 8, 6), c: '#ffc8b8', p: [0, .08, .12] }], 'shell');
      const starfish = V.star('#ff8fa8', .5).geometry;
      for (let i = 0; i < n; i++) for (let k = 0; k < 5; k++) {
        const m = new T.Mesh(k % 2 ? shell : starfish, k % 2 ? V.mat('#ffffff', { vc: true }) : V.mat('#ff8fa8')); m.scale.setScalar(k % 2 ? 1 : .6);
        if (!(k % 2)) m.rotation.x = -Math.PI / 2;
        m.position.set(-13 + r() * 26, .05, my.lz(i) + (r() - .5) * 1.2); m.userData.v = 2.5; V.root.add(m); my.deco.push(m);
      }
      for (let k = 0; k < 7; k++) { const m = V.model(k % 2 ? 'palm' : 'palm-bend', { h: 5 + r() * 1.5, x: -16 + k * 5.2, z: back - .6 - r() * 1.2, ry: r() * 6 }); m.userData.v = 1.04; my.deco.push(m); }
      V.scatter('rocks-sand', [[-11, back + .6, .7, 1], [12, back + .4, .8, 2]]);
    },

    draw3d(V, st, v) {
      const T = V.THREE, my = V.my, t = v.t;
      V.hud.timer(TIME - t);
      my.deco.forEach(m => { m.position.x -= m.userData.v * V.dt; if (m.position.x < -16) m.position.x += 32; });
      my.lanes.forEach((L, s) => {
        const p = V.players[s], A = L.A;
        // runner
        const h = height(st.jump[s], t) / 45;
        const stunned = t < st.stun[s];
        A.g.position.y = h;
        A.blob.position.y = .02 - h; A.blob.scale.setScalar(1.05 * (1 - Math.min(.6, h / 3))); if (A.ring) A.ring.position.y = .03 - h;
        if (stunned) A.play('idle'); else if (h > 0) A.play('jump', { speed: .9 }); else A.play('sprint', { speed: 1.15 });
        L.dz.visible = stunned; if (stunned) L.dz.rotation.y = V.time * 5;
        A.g.rotation.z = stunned ? Math.sin(V.time * 10) * .1 : 0;
        if (h > 0 && !L.air) { L.air = true; A.squash(.28); V.sparks([A.g.position.x, .1, L.z], { n: 5, color: '#f0d9a8', speed: 1.5, up: .6, gravity: 2, life: .4, size: .5 }); }
        if (h === 0 && L.air) { L.air = false; A.squash(-.22); V.bits([A.g.position.x, .05, L.z], { kind: 'drop', n: 5, colors: ['#f4dcaa', '#e8c98e'], speed: 1.6, up: 1.6, life: .5, size: .7, floor: 0 }); }
        // crabs: reuse a small pool of meshes for the ones on screen
        let used = 0;
        st.crabs.forEach((c, i) => {
          const px = START_X - (t - c[0]) * c[1];
          if (px < -80 || px > 1060) return;
          let m = L.pool[used];
          if (!m) { m = new T.Mesh(my.crabGeo[0], my.crabMat); m.castShadow = true; V.root.add(m); L.pool.push(m); }
          used++;
          const r = st.res[s][i], big = !!c[2];
          m.visible = true;
          m.geometry = my.crabGeo[big ? 1 : 0];
          m.material = r === 1 ? my.crabFade : my.crabMat;
          const sc = big ? 1.25 : 1;
          m.scale.setScalar(sc);
          m.position.set(my.wx(px), Math.abs(Math.sin(V.time * 14 + i)) * .06, L.z);
          m.rotation.set(0, 0, r === 2 ? Math.PI : Math.sin(V.time * 14 + i) * .1);
          if (r === 2) m.position.y = .55;
          // effects when a crab gets hopped or bonks the runner
          if (r && L.res[i] !== r) {
            if (r === 1) V.pop('+1', [A.g.position.x, 2.4 + h, L.z], { cls: 'good small' });
            if (r === 2) { V.pop('Bonk!', [A.g.position.x, 2.3, L.z], { cls: 'bad' }); V.sparks([A.g.position.x + .5, .8, L.z], { n: 14, color: ['#fff', '#ffd84a'], speed: 4, up: 2, life: .5 }); A.squash(-.35); V.shake(.15); }
          }
          L.res[i] = r;
        });
        for (let k = used; k < L.pool.length; k++) L.pool[k].visible = false;
        // score + key at the start of the lane
        V.label('sc' + s, `<span class="m3-chip pc big" style="--pc:${p.color}"><span class="em">${p.avatar}</span><b>${st.score[s]}</b>${V.kbd(s)}</span>`, st.n === 1 ? [A.g.position.x, 0, L.z] : [0, .3, L.z], st.n === 1 ? { dy: 44 } : { sx: 14 });
      });
    },

    draw(g, st, v) {
      const t = v.t;
      D.bg(g, '#8fd8ff', '#f5c97f');
      const lanes = D.lanes(st.n, 0, 540);
      lanes.forEach((L, s) => {
        const p = v.players[s];
        const ground = L.top + L.h - 18;
        const scale = Math.min(1, L.h / 125);
        // beach: palms scroll by slowly in the back, shells quickly in the front
        g.save(); g.beginPath(); g.rect(0, L.top, 960, L.h); g.clip();
        D.laneBeach(g, L, t, s);
        for (let k = 0; k < 4; k++) D.palm(g, ((k * 300 - t * 50) % 1200 + 1200) % 1200 - 120, L.top + L.h * .64, L.h * .58, t, { lean: .2 });
        for (let k = 0; k < 6; k++) D.emoji(g, '🐚', ((k * 190 - t * 120) % 1140 + 1140) % 1140 - 90, ground + 2, 18 * scale, 0, .9, { shadow: false });
        g.restore();
        // crabs
        st.crabs.forEach((c, i) => {
          const x = START_X - (t - c[0]) * c[1];
          if (x < -40 || x > 1000) return;
          const r = st.res[s][i];
          D.shadow(g, x, ground + 2, 46 * scale, .3);
          D.emoji(g, c[2] ? '🦞' : '🦀', x, ground - 14 * scale, (c[2] ? 50 : 40) * scale, r === 2 ? 0.5 : Math.sin(t * 14 + i) * 0.12, r === 1 ? .6 : 1);
        });
        // runner
        const h = height(st.jump[s], t) * scale;
        const stunned = t < st.stun[s];
        const ry = ground - 26 * scale - h;
        g.fillStyle = 'rgba(0,0,0,.15)';
        g.beginPath(); g.ellipse(RUN_X, ground, 24 * scale * (1 - h / 200), 6, 0, 0, Math.PI * 2); g.fill();
        D.avatar(g, p, RUN_X, ry, 24 * scale, null, { rot: stunned ? Math.sin(t * 20) * 0.5 : (h > 0 ? -0.2 : Math.sin(t * 18) * 0.08) });
        if (stunned) D.emoji(g, '💫', RUN_X + 10, ry - 30 * scale, 26 * scale);
        // label + score
        D.panel(g, 8, L.top + 6, 130, 30, { r: 12 });
        D.text(g, `${p.avatar} ${st.score[s]} 🦀`, 73, L.top + 21, 17, '#ffffff');
        if (v.keys[s]) D.key(g, v.keys[s], 82, ground - 30 * scale, p.color);
      });
      D.timer(g, TIME - t, 480, 24);
    },
  });
})();
