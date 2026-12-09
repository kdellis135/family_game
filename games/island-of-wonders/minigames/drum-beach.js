/* 🥁 BEACH DRUMS — rhythm. Tap when a coconut reaches your drum. Everyone plays the same song! */
(function () {
  const { D } = MG;
  const HIT_X = 200, SPEED = 330, BEAT = 0.5;
  const WIN = [0.06, 0.11, 0.17];          // perfect, great, ok (seconds)
  // the song: beats where a note appears (1 = note). Add or change patterns to make new songs.
  const SONGS = [
    '1010101011011010' + '1010110110101111',
    '1001101010011011' + '1101101010101101',
    '1110101011101010' + '1011011010111101',
  ];

  MiniGames.register({
    id: 'drum-beach', name: 'Beach Drums', icon: '🥁', kind: 'ffa', control: 'tap', maxTime: 26,
    pressSound: 'drum',
    howto: 'Tap your key when a coconut 🥥 hits your drum. Perfect timing = more points!',

    init(ctx) {
      const song = SONGS[Math.random() * SONGS.length | 0];
      const notes = [];
      for (let i = 0; i < song.length; i++) if (song[i] === '1') notes.push(+(2.2 + i * BEAT).toFixed(2));
      const n = ctx.n;
      return {
        n, notes, end: notes[notes.length - 1] + 1.2, over: false,
        hit: Array.from({ length: n }, () => Array(notes.length).fill(-1)),   // -1 coming, 0 miss, 1 ok, 2 great, 3 perfect
        hitT: Array.from({ length: n }, () => Array(notes.length).fill(0)),
        score: Array(n).fill(0), combo: Array(n).fill(0),
      };
    },

    input(st, s, down) {
      if (!down) return;
      let best = -1, bd = 9;
      st.notes.forEach((nt, i) => {
        if (st.hit[s][i] !== -1) return;
        const d = Math.abs(st.t - nt);
        if (d < bd) { bd = d; best = i; }
      });
      if (best < 0 || bd > WIN[2]) return;
      const grade = bd <= WIN[0] ? 3 : bd <= WIN[1] ? 2 : 1;
      st.hit[s][best] = grade;
      st.hitT[s][best] = +st.t.toFixed(2);
      st.combo[s]++;
      st.score[s] += grade + (st.combo[s] >= 5 ? 1 : 0);
    },

    tick(st) {
      for (let s = 0; s < st.n; s++) {
        st.notes.forEach((nt, i) => {
          if (st.hit[s][i] === -1 && st.t > nt + WIN[2]) { st.hit[s][i] = 0; st.combo[s] = 0; }
        });
      }
      if (st.t >= st.end) st.over = true;
    },

    result(st) { return { scores: st.score.slice(), labels: st.score.map(s => `${s} pts`) }; },

    soloGoal: 'Drum up 30 points!',
    soloWin: st => st.score[0] >= 30,

    bot(st, s) {
      return st.notes.some((nt, i) => st.hit[s][i] === -1 && Math.abs(st.t - (nt + (s - 1.5) * 0.02)) < 0.03);
    },

    // ---------------------------------------------------------------- 3D: sunset beach party; coconuts drop down a beam of light onto each drum
    build3d(V, st) {
      const T = V.THREE, my = V.my, n = st.n;
      V.env('sunset', { sea: true, sand: true, shoreZ: -5, shadowBox: 10 });
      V.cam([0, 3.1, 12.8], [0, 2.6, -1], 40);
      V.scatter('palm', [[-10, -2.6, 6.4, .4], [10.6, -1.6, 5.8, 3], [-12.5, 1.5, 5.4, 1]]);
      V.scatter('palm-bend', [[8.6, -4, 6, 3.6], [-7.8, -4.4, 5.6, .2]]);
      V.scatter('rocks-sand', [[-8.4, 2.6, .9, 0], [9.2, 3, .8, 2]]);
      // tiki torches
      my.fl = [];
      for (const x of [-7.4, -4.6, 4.6, 7.4]) {
        const z = Math.abs(x) > 6 ? -.6 : -2.6;
        const pole = new T.Mesh(new T.CylinderGeometry(.07, .1, 2.4, 7), V.mat('#5a3a20')); pole.position.set(x, 1.2, z); pole.castShadow = true; V.root.add(pole);
        const cup = new T.Mesh(new T.CylinderGeometry(.2, .12, .24, 8), V.mat('#3a2a1a')); cup.position.set(x, 2.45, z); V.root.add(cup);
        const fl = V.glow('#ffb347', 1.5, .95); fl.position.set(x, 2.75, z); V.root.add(fl); my.fl.push(fl);
      }
      const torchLight = new T.PointLight('#ff9a50', 6, 14, 1.5); torchLight.position.set(0, 3.2, 0); V.root.add(torchLight);
      // a beam texture (bright at the bottom, fading up)
      const bc = document.createElement('canvas'); bc.width = 16; bc.height = 256; const bg = bc.getContext('2d');
      const gr = bg.createLinearGradient(0, 256, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(.3, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      bg.fillStyle = gr; bg.fillRect(0, 0, 16, 256);
      const beamTex = new T.CanvasTexture(bc);
      my.nutGeo = V.merge([{ g: new T.IcosahedronGeometry(.26, 1), c: '#6b4226', s: [1, .92, 1] }, { g: new T.SphereGeometry(.05, 6, 4), c: '#2a160a', p: [.08, .14, .19] }, { g: new T.SphereGeometry(.05, 6, 4), c: '#2a160a', p: [-.08, .14, .19] }, { g: new T.SphereGeometry(.05, 6, 4), c: '#2a160a', p: [0, .02, .25] }], 'coconut-drum');
      my.nutMat = V.mat('#ffffff', { vc: true, phong: true, shine: 30 });
      my.fadeMat = V.mat('#ffffff', { vc: true, opacity: .35 });
      const gap = n <= 2 ? 3.8 : n === 3 ? 3.2 : 2.75;
      my.x = i => (i - (n - 1) / 2) * gap;
      my.top = 1.0; my.VS = 1.55;            // drum top height; how fast the coconuts fall (world units a second)
      my.L = Array.from({ length: n }, (_, i) => {
        const p = V.players[i], x = my.x(i), dx = x + .5, z = 1.3;
        const drum = new T.Mesh(V.merge([
          { g: new T.CylinderGeometry(.55, .44, .85, 22), c: '#8a4a24', p: [0, .43, 0] },
          { g: new T.CylinderGeometry(.57, .57, .11, 22), c: p.color, p: [0, .82, 0] },
          { g: new T.CylinderGeometry(.52, .52, .03, 22), c: '#f6e7c8', p: [0, .885, 0] },
          { g: new T.CylinderGeometry(.47, .47, .09, 22), c: p.color, p: [0, .09, 0] },
          { g: new T.CylinderGeometry(.57, .57, .04, 22), c: '#e9c07a', p: [0, .55, 0] },
        ], 'drum|' + p.color), V.mat('#ffffff', { vc: true, phong: true, shine: 40 }));
        drum.position.set(dx, 0, z); drum.castShadow = true; V.root.add(drum);
        const beam = new T.Mesh(new T.CylinderGeometry(.42, .42, 4.2, 20, 1, true), new T.MeshBasicMaterial({ map: beamTex, color: p.color, transparent: true, opacity: .5, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
        beam.position.set(dx, my.top + 2.1, z); beam.renderOrder = 5; V.root.add(beam);
        const ring = new T.Mesh(new T.RingGeometry(.6, .74, 32).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .6, depthWrite: false }));
        ring.position.set(dx, my.top - .05, z); ring.renderOrder = 6; V.root.add(ring);
        const A = V.char(i); A.g.position.set(x - .55, 0, z - .1); A.g.rotation.y = .55; V.root.add(A.g);
        return { x, dx, z, A, drum, beam, ring, pool: [], seen: {}, hitAt: -9 };
      });
    },

    draw3d(V, st, v) {
      const T = V.THREE, my = V.my, t = v.t;
      // local backing beat (each computer plays its own so it sounds on time)
      const beat = Math.floor((t - 2.2) / BEAT);
      if (t > 1 && t < st.end && (v.local.beat == null || beat > v.local.beat)) { v.local.beat = beat; if (beat >= -4) MG.play(beat % 2 ? 'tick' : 'beat'); }
      V.hud.msg(t < 2.2 ? 'Get ready… <span class="em">🎵</span>' : null);
      V.hud.timer(st.end - t);
      const pulse = t > 2.2 ? Math.max(0, 1 - ((t - 2.2) % BEAT) / BEAT * 3) : 0;
      my.fl.forEach((f, k) => f.scale.setScalar(1.5 * (1 + Math.sin(V.time * 12 + k * 3) * .07 + pulse * .12)));
      my.L.forEach((L, s) => {
        const p = V.players[s], A = L.A;
        let used = 0;
        st.notes.forEach((nt, i) => {
          const h = st.hit[s][i];
          if (h > 0 && !L.seen[i]) {
            L.seen[i] = 1; L.hitAt = V.time;
            const top = [L.dx, my.top + .1, L.z];
            V.pop(['', 'OK', 'Great!', 'Perfect!'][h], [L.dx, my.top + 1.5, L.z], { cls: h === 3 ? 'good' : h === 2 ? 'great' : 'small' });
            V.sparks(top, { n: 6 + h * 5, color: [p.color, '#ffffff', '#ffd08a'], speed: 2 + h * .6, up: 2.5, life: .6, size: .6 });
            V.bits(top, { kind: 'drop', n: 6, colors: ['#f2e6d0', '#6b4226'], speed: 2, up: 3, life: .6, size: .8 });
            V.wave([L.dx, my.top + .02, L.z], h === 3 ? '#9cffc8' : '#ffd08a', { size: 2.2 + h * .4, life: .45 });
            A.play(i % 2 ? 'interact-right' : 'interact-left', { once: true, speed: 2.6, restart: true });
          }
          if (h > 0) return;
          const dtn = nt - t;                                     // seconds until this coconut reaches the drum
          if (dtn > (1000 - HIT_X) / SPEED || dtn < -.6) return;
          let m = L.pool[used];
          if (!m) { m = new T.Mesh(my.nutGeo, my.nutMat); m.castShadow = true; const gl = V.glow(p.color, 1.3, .6); m.add(gl); m.userData.gl = gl; V.root.add(m); L.pool.push(m); }
          used++;
          const missed = h === 0;
          m.visible = true; m.material = missed ? my.fadeMat : my.nutMat; m.userData.gl.visible = !missed;
          m.position.set(L.dx, Math.max(.25, my.top + .25 + dtn * my.VS), L.z);
          m.rotation.set(dtn * 4, dtn * 3, 0);
          m.scale.setScalar(1 + Math.max(0, 1 - Math.abs(dtn) * 3) * .2);
        });
        for (let k = used; k < L.pool.length; k++) L.pool[k].visible = false;
        // the drum bounces on a hit
        const since = V.time - L.hitAt, b = since < .18 ? Math.sin(since / .18 * Math.PI) : 0;
        L.drum.scale.set(1 + b * .12, 1 - b * .14, 1 + b * .12);
        L.ring.material.opacity = .35 + b * .6 + pulse * .25; L.ring.scale.setScalar(1 + b * .2);
        L.beam.material.opacity = .35 + pulse * .2 + b * .3;
        const combo = st.combo[s] >= 5 ? ` <span class="combo"><span class="em">🔥</span>${st.combo[s]}</span>` : '';
        V.label('sc' + s, `<span class="m3-chip pc" style="--pc:${p.color}"><b>${st.score[s]}</b>${combo}${V.kbd(s)}</span>`, [L.x, 0, L.z], { dy: 32 });
      });
    },

    draw(g, st, v) {
      const t = v.t;
      D.scene(g, 'sunset', t);
      // local backing beat (each computer plays its own so it sounds on time)
      const beat = Math.floor((t - 2.2) / BEAT);
      if (t > 1 && t < st.end && (v.local.beat == null || beat > v.local.beat)) { v.local.beat = beat; if (beat >= -4) MG.play(beat % 2 ? 'tick' : 'beat'); }
      if (t < 2.2) D.pill(g, 'Get ready... 🎵', 480, 26, { size: 20 });
      const lanes = D.lanes(st.n, 50, 535);
      lanes.forEach((L, s) => {
        const p = v.players[s];
        const sc = Math.min(1, L.h / 120);
        D.panel(g, 10, L.top + 6, 940, L.h - 12, { bg: 'rgba(20,14,50,.45)', border: 'rgba(255,255,255,.25)', r: 20 });
        const lg = g.createLinearGradient(HIT_X, 0, 940, 0); lg.addColorStop(0, 'rgba(255,220,160,.25)'); lg.addColorStop(1, 'rgba(255,220,160,0)');
        g.fillStyle = lg; g.fillRect(HIT_X, L.mid - 2, 800, 4);
        // drum + avatar
        D.avatar(g, p, 60, L.mid, 26 * sc, null);
        const lastHit = Math.max(...st.hitT[s]);
        const bump = t - lastHit < 0.12 ? 1.15 : 1;
        if (bump > 1) D.glow(g, HIT_X, L.mid, 60 * sc, '#ffd08a', .8);
        D.emoji(g, '🥁', HIT_X, L.mid, 54 * sc * bump);
        g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 3;
        g.beginPath(); g.arc(HIT_X, L.mid, 34 * sc, 0, Math.PI * 2); g.stroke();
        // notes
        st.notes.forEach((nt, i) => {
          const h = st.hit[s][i];
          const x = HIT_X + (nt - t) * SPEED;
          if (h > 0) {
            const a = t - st.hitT[s][i];
            if (a < 0.5) D.text(g, ['', 'OK', 'Great!', 'Perfect!'][h], HIT_X, L.mid - 30 * sc - a * 60, 18 + h * 2, ['#fff', '#fff', '#ffe066', '#7dffb0'][h], 'center', 'rgba(0,0,0,.35)');
            return;
          }
          if (x < HIT_X - 60 || x > 980) return;
          // a glowing beat gem in the player's colour (faded once it has been missed)
          const r = 16 * sc, near = Math.max(0, 1 - Math.abs(x - HIT_X) / 120);
          g.save(); g.globalAlpha = h === 0 ? .3 : 1;
          if (h !== 0) D.glow(g, x, L.mid, r * (2 + near), p.color, .35 + near * .4);
          const gr = g.createRadialGradient(x - r * .35, L.mid - r * .4, r * .1, x, L.mid, r);
          gr.addColorStop(0, '#ffffff'); gr.addColorStop(.35, p.color); gr.addColorStop(1, 'rgba(20,10,40,.9)');
          g.fillStyle = gr; g.beginPath(); g.arc(x, L.mid, r, 0, Math.PI * 2); g.fill();
          g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2.5; g.stroke();
          g.restore();
          D.text(g, '♪', x, L.mid + 1, 18 * sc, '#ffffff');
        });
        D.text(g, `${st.score[s]}`, 930, L.mid, 26, '#fff', 'right', 'rgba(0,0,0,.25)');
        if (st.combo[s] >= 5) D.text(g, `🔥${st.combo[s]}`, 930, L.mid + 24 * sc, 16, '#ffe066', 'right');
        if (v.keys[s]) D.key(g, v.keys[s], 129, L.mid, p.color);
      });
    },
  });
})();
