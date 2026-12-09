/* 🥥 COCONUT TOSS — hold and release. HOLD your key to charge, LET GO to throw into the bucket. 3 throws each! */
(function () {
  const { D } = MG;
  const THROWS = 3, TIME = 26, PERIOD = 1.5, FLIGHT = 0.8, X0 = 150, RANGE = 760;

  const power = (hold, t) => MG.pp((t - hold) / (PERIOD / 2));
  const landX = pw => X0 + 20 + pw * RANGE;
  const pointsFor = d => d < 22 ? 10 : d < 55 ? 7 : d < 100 ? 4 : d < 170 ? 2 : 1;

  MiniGames.register({
    id: 'coconut-toss', name: 'Coconut Toss', icon: '🥥', kind: 'ffa', control: 'hold', maxTime: TIME + 2,
    howto: 'HOLD your key to charge up, LET GO to throw the coconut into the bucket! 3 throws.',

    init(ctx) {
      const n = ctx.n;
      return {
        n, over: false,
        targets: Array.from({ length: THROWS }, () => Math.round(X0 + 260 + Math.random() * 500)),
        hold: Array(n).fill(null), k: Array(n).fill(0), fly: Array(n).fill(null),   // fly = [t0, x, pts]
        score: Array(n).fill(0), hist: Array.from({ length: n }, () => []),
      };
    },

    input(st, s, down) {
      if (st.k[s] >= THROWS || st.fly[s]) return;
      if (down) { if (st.hold[s] == null) st.hold[s] = st.t; return; }
      if (st.hold[s] == null) return;
      const pw = power(st.hold[s], st.t);
      st.hold[s] = null;
      const x = Math.round(landX(pw));
      st.fly[s] = [st.t, x, pointsFor(Math.abs(x - st.targets[st.k[s]]))];
      MG.sfx(st, 'whoosh');
    },

    tick(st) {
      for (let s = 0; s < st.n; s++) {
        const f = st.fly[s];
        if (f && st.t - f[0] >= FLIGHT + 0.6) {
          st.score[s] += f[2];
          st.hist[s].push(f[2]);
          st.k[s]++;
          st.fly[s] = null;
        } else if (f && !f[3] && st.t - f[0] >= FLIGHT) {
          f[3] = 1;
          MG.sfx(st, f[2] >= 10 ? 'win' : f[2] >= 4 ? 'coin' : 'splash');
        }
      }
      if (st.t >= TIME || st.k.every(k => k >= THROWS)) st.over = true;
    },

    result(st) { return { scores: st.score.slice(), labels: st.score.map(s => `${s} pts`) }; },

    soloGoal: 'Score 15 points with your 3 coconuts!',
    soloWin: st => st.score[0] >= 15,

    bot(st, s) {
      if (st.k[s] >= THROWS || st.fly[s]) return false;
      if (st.hold[s] == null) return st.t > 0.5 + s * 0.3;
      const want = (st.targets[st.k[s]] - X0 - 20) / RANGE;
      return Math.abs(power(st.hold[s], st.t) - want) > 0.03 + s * 0.02;
    },

    // ---------------------------------------------------------------- 3D: a throwing lane per player, a bucket on the sand, coconuts flying
    build3d(V, st) {
      const T = V.THREE, my = V.my, n = st.n;
      const gap = n === 1 ? 0 : n === 2 ? 3.4 : n === 3 ? 3 : 2.75;
      my.lz = i => (i - (n - 1) / 2) * gap;
      my.wx = px => (px - 370) / 72;
      const back = my.lz(0) - 2.4, span = n * gap;
      V.env('beach', { sea: true, sand: true, shoreZ: back - 2.6, sandSize: [90, 40], shadowBox: 13, glint: .6 });
      if (n === 1) V.cam([1, 3.6, 11.5], [1, 1.3, -3], 40);          // alone: a lower camera, the lane in the bottom third
      else V.cam([0, 4.4 + span * .56, 9.6 + span * .6], [0, .4, -.3 - span * .07], 36);
      V.scatter('palm', [[-12, back - 1, 6, .4], [-6, back - 1.6, 5.4, 2], [3, back - 1.2, 6.2, 1], [10.5, back - .8, 5.6, 3]]);
      V.scatter('palm-bend', [[-2, back - 2.2, 5.5, 1.6], [7, back - 2.4, 5.2, 4]]);
      V.scatter('rocks-sand', [[-11.5, back + .8, .8, 1], [12, back + .6, .8, 2]]);
      const track = V.mat('#ecd3a0'), mark = V.mat('#d8b47a');
      // the bucket (wooden pail with metal bands) and the coconut
      const bucket = V.merge([
        { g: new T.CylinderGeometry(.5, .4, .7, 20, 1, true), c: '#b07a40', p: [0, .35, 0] },
        { g: new T.CircleGeometry(.4, 20).rotateX(-Math.PI / 2), c: '#7a5229', p: [0, .02, 0] },
        { g: new T.TorusGeometry(.49, .035, 6, 24).rotateX(Math.PI / 2), c: '#8f9ab8', p: [0, .62, 0] },
        { g: new T.TorusGeometry(.43, .035, 6, 24).rotateX(Math.PI / 2), c: '#8f9ab8', p: [0, .14, 0] },
      ], 'bucket');
      const bucketMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
      my.nutGeo = V.merge([{ g: new T.IcosahedronGeometry(.27, 1), c: '#6b4226', s: [1, .92, 1] }, { g: new T.SphereGeometry(.055, 6, 4), c: '#2a160a', p: [.08, .15, .19] }, { g: new T.SphereGeometry(.055, 6, 4), c: '#2a160a', p: [-.08, .15, .19] }], 'coconut');
      my.nutMat = V.mat('#ffffff', { vc: true });
      my.L = Array.from({ length: n }, (_, i) => {
        const z = my.lz(i), p = V.players[i];
        const m = new T.Mesh(new T.PlaneGeometry(24, 1.75).rotateX(-Math.PI / 2), track); m.position.set(1.5, .01, z); m.receiveShadow = true; V.root.add(m);
        for (let k = 1; k <= 7; k++) { const s = new T.Mesh(new T.BoxGeometry(.05, .02, .5), mark); s.position.set(my.wx(X0 + k * 110), .025, z); V.root.add(s); }
        const A = V.char(i); A.g.position.set(my.wx(X0 - 95), 0, z); A.g.rotation.y = Math.PI / 2; V.root.add(A.g);
        const b = new T.Mesh(bucket, bucketMat); b.castShadow = true; b.position.set(my.wx(st.targets[0]), 0, z); V.root.add(b);
        const bs = V.star('#ffcc3d', .38); bs.position.set(b.position.x, 1.3, z); V.root.add(bs);
        const nut = new T.Mesh(my.nutGeo, my.nutMat); nut.castShadow = true; V.root.add(nut);
        const sh = V.blob(.7); V.root.add(sh);
        const aim = new T.Mesh(new T.RingGeometry(.32, .42, 28).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: p.color, transparent: true, opacity: .9, depthWrite: false })); aim.position.y = .04; aim.renderOrder = 5; V.root.add(aim);
        return { z, A, b, bs, nut, sh, aim, k: -1, landed: false, fly: null };
      });
    },

    draw3d(V, st, v) {
      const my = V.my, t = v.t;
      V.hud.timer(TIME - t);
      my.L.forEach((L, s) => {
        const p = V.players[s], A = L.A;
        const k = Math.min(st.k[s], THROWS - 1), done = st.k[s] >= THROWS;
        // the bucket hops to the next spot when a new throw starts
        const bx = my.wx(st.targets[k]);
        L.b.position.x = V.damp(L.b.position.x, bx, 10);
        L.b.visible = L.bs.visible = !done;
        L.bs.position.x = L.b.position.x; L.bs.position.y = 1.35 + Math.sin(V.time * 3 + s) * .1; L.bs.rotation.y = V.time * 2;
        // charging: power meter + aim ring
        const holding = st.hold[s] != null, f = st.fly[s];
        L.aim.visible = holding;
        if (holding) {
          const pw = power(st.hold[s], t);
          L.aim.position.set(my.wx(landX(pw)), .04, L.z);
          const c = pw > .8 ? '#ff5d73' : pw > .4 ? '#ffb020' : '#2ecc71';
          V.label('pw' + s, `<div class="m3-power" style="--c:${c}"><i style="width:${Math.round(pw * 100)}%"></i></div>`, [A.g.position.x + .1, 2.55, L.z]);
          if (A.cur !== 'holding-right') A.play('holding-right');
        } else if (!f && A.cur === 'holding-right') A.play('idle');
        // the coconut: in the hand, flying, or landed
        if (f) {
          if (L.fly !== f[0]) { L.fly = f[0]; L.landed = false; A.play('attack-melee-right', { once: true, speed: 1.6 }); A.squash(.15); }
          const a = Math.min(1, (t - f[0]) / FLIGHT);
          const x0 = A.g.position.x + .5, x1 = my.wx(f[1]);
          const x = x0 + (x1 - x0) * a, y = 1.1 * (1 - a) + .25 + Math.sin(a * Math.PI) * 3.2;
          L.nut.position.set(x, y, L.z); L.nut.rotation.set(a * 9, 0, -a * 12);
          L.sh.position.set(x, .03, L.z); L.sh.scale.setScalar(.7 * (1 - Math.sin(a * Math.PI) * .5)); L.sh.visible = true;
          if (a >= 1 && !L.landed) {
            L.landed = true;
            const pts = f[2], at = [x1, .5, L.z];
            if (pts >= 10) { V.pop('IN! +10', [x1, 2.2, L.z], { cls: 'gold' }); V.sparks(at, { n: 30, color: ['#ffe27a', '#fff', '#ffb000'], speed: 4, up: 4, life: 1, size: .7 }); V.wave([x1, .05, L.z], '#ffe27a', { size: 3 }); L.b.scale.set(1.2, .8, 1.2); A.play('emote-yes', { once: true }); }
            else { V.pop('+' + pts, [x1, 1.6, L.z], { cls: pts >= 4 ? 'good' : 'small' }); V.bits([x1, .1, L.z], { kind: 'drop', n: 10, colors: ['#f4dcaa', '#e8c98e'], speed: 2, up: 2.5, life: .6, size: .9, floor: 0 }); }
          }
          if (L.landed) { L.nut.position.y = Math.max(.2, L.nut.position.y); if (f[2] >= 10) L.nut.visible = (t - f[0]) < FLIGHT + .08; }
          else L.nut.visible = true;
        } else {
          L.nut.visible = !done; L.sh.visible = false;
          L.nut.position.set(A.g.position.x + .32, holding ? 1.25 + Math.sin(V.time * 20) * .02 : .95, L.z + .25); L.nut.rotation.set(0, 0, 0);
        }
        L.b.scale.x = V.damp(L.b.scale.x, 1, 8); L.b.scale.y = V.damp(L.b.scale.y, 1, 8); L.b.scale.z = L.b.scale.x;
        const left = Math.max(0, THROWS - st.k[s] - (f ? 1 : 0));
        V.label('sc' + s, `<span class="m3-chip pc big" style="--pc:${p.color}"><span class="em">${p.avatar}</span><b>${st.score[s]}</b><small class="nuts">${'●'.repeat(left)}${'○'.repeat(THROWS - left)}</small>${V.kbd(s)}</span>`, st.n === 1 ? [A.g.position.x, 0, L.z] : [0, .3, L.z], st.n === 1 ? { dy: 44 } : { sx: 14 });
      });
    },

    draw(g, st, v) {
      const t = v.t;
      D.bg(g, '#8fd8ff', '#f5c97f');
      const lanes = D.lanes(st.n, 0, 540);
      lanes.forEach((L, s) => {
        const p = v.players[s];
        const sc = Math.min(1, L.h / 120);
        const ground = L.top + L.h - 14;
        g.save(); g.beginPath(); g.rect(0, L.top, 960, L.h); g.clip();
        D.laneBeach(g, L, t, s);
        D.palm(g, 905, ground + 4, L.h * .8, t, { lean: -.3 });
        g.restore();
        // distance marks
        for (let k = 1; k <= 7; k++) { g.fillStyle = 'rgba(160,110,30,.15)'; g.fillRect(X0 + k * 110, ground - 4, 3, 8); }
        const k = Math.min(st.k[s], THROWS - 1);
        const done = st.k[s] >= THROWS;
        const tx = st.targets[k];
        if (!done) {
          D.shadow(g, tx, ground - 2, 60 * sc, .3);
          D.emoji(g, '🪣', tx, ground - 18 * sc, 44 * sc);
          D.emoji(g, '⭐', tx, ground - 50 * sc, 18 * sc, 0, .5 + .5 * Math.sin(t * 5));
        }
        // thrower
        D.avatar(g, p, X0 - 70, ground - 28 * sc, 24 * sc, null);
        // power meter
        if (st.hold[s] != null) {
          const pw = power(st.hold[s], t);
          D.bar(g, X0 - 30, ground - 70 * sc, 18, 60 * sc, 1, 'rgba(0,0,0,.1)');
          D.rrect(g, X0 - 30, ground - 10 * sc - 60 * sc * pw, 18, Math.max(6, 60 * sc * pw), 8, pw > .8 ? '#ff5d73' : pw > .4 ? '#ffb020' : '#2ecc71');
          // aim ghost
          g.strokeStyle = 'rgba(0,0,0,.25)'; g.setLineDash([6, 6]); g.lineWidth = 2;
          g.beginPath(); g.moveTo(landX(pw), ground - 4); g.lineTo(landX(pw), ground - 26 * sc); g.stroke(); g.setLineDash([]);
        }
        // flying coconut
        const f = st.fly[s];
        if (f) {
          const a = Math.min(1, (t - f[0]) / FLIGHT);
          const x = X0 + (f[1] - X0) * a;
          const y = ground - 20 * sc - Math.sin(a * Math.PI) * (L.h * .55);
          if (a < 1) D.shadow(g, x, ground - 2, 30 * sc * (1 - Math.sin(a * Math.PI) * .5), .25);
          D.emoji(g, '🥥', x, y, 30 * sc, a * 8);
          if (a >= 1) {
            if (f[2] >= 10) D.glow(g, f[1], ground - 30 * sc, 60 * sc, '#ffe27a', .7);
            D.pill(g, f[2] >= 10 ? 'IN! +10' : `+${f[2]}`, f[1], ground - 66 * sc - 3, { size: 17, color: f[2] >= 10 ? '#ffe27a' : '#ffffff' });
          }
        } else if (!done) {
          D.emoji(g, '🥥', X0 - 30, ground - 20 * sc, 24 * sc);
        }
        // score
        D.panel(g, 770, L.top + 6, 120, 30, { r: 12 });
        D.text(g, `${st.score[s]} pts`, 830, L.top + 21, 17, '#ffffff');
        D.text(g, '🥥'.repeat(Math.max(0, THROWS - st.k[s] - (f ? 1 : 0))), 830, L.top + 48, 14, '#23304a');
        if (v.keys[s]) D.key(g, v.keys[s], 34, L.top + 21, p.color);
      });
      D.timer(g, TIME - t, 480, 24);
    },
  });
})();
