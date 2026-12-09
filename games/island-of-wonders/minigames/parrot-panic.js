/* 🦜 PARROT PANIC — reaction tap. Wait for the SQUAWK, then tap! Tapping early makes you dizzy (just for a moment). */
(function () {
  const ROUNDS = 3;
  const { D } = MG;

  MiniGames.register({
    id: 'parrot-panic', name: 'Parrot Panic', icon: '🦜', kind: 'ffa', control: 'tap', maxTime: 30,
    howto: 'Wait for the parrot to SQUAWK, then tap as fast as you can! Too early makes you dizzy 💫',

    init(ctx) {
      const n = ctx.n;
      const st = { n, round: 0, pts: Array(n).fill(0), total: Array(n).fill(0), over: false };
      newRound(st, 0.6);
      return st;
    },

    input(st, s, down) {
      if (!down || st.phase === 'show') return;
      if (st.phase === 'wait') {
        if (!st.early[s]) { st.early[s] = 1; MG.sfx(st, 'boing'); }
        return;
      }
      // fired
      if (st.react[s] != null) return;
      if (st.early[s] && st.t < st.fired + 0.45) return; // still dizzy
      st.react[s] = +(st.t - st.fired).toFixed(3);
      MG.sfx(st, 'pop');
    },

    tick(st) {
      if (st.phase === 'wait') {
        if (st.fake && !st.fakeDone && st.t >= st.fake) { st.fakeDone = true; MG.sfx(st, 'click'); }
        if (st.t >= st.fireAt) { st.phase = 'fire'; st.fired = st.t; MG.sfx(st, 'squawk'); }
      } else if (st.phase === 'fire') {
        const all = st.react.every(r => r != null);
        if (all || st.t > st.fired + 2.2) {
          // points: fastest gets n, next n-1, ... nobody pressing gets 0
          const order = st.react.map((r, i) => [r, i]).filter(x => x[0] != null).sort((a, b) => a[0] - b[0]);
          st.place = Array(st.n).fill(null);
          order.forEach(([r, i], k) => { st.pts[i] += st.n - k; st.total[i] += r; st.place[i] = k; });
          st.react.forEach((r, i) => { if (r == null) st.total[i] += 2.5; });
          st.phase = 'show'; st.showUntil = st.t + 1.6;
          MG.sfx(st, 'coin');
        }
      } else if (st.phase === 'show' && st.t >= st.showUntil) {
        if (st.round + 1 >= ROUNDS) st.over = true;
        else { st.round++; newRound(st, st.t + 0.4); }
      }
    },

    result(st) {
      return {
        scores: st.pts.map((p, i) => p * 100 - st.total[i]),   // ties broken by total reaction time
        labels: st.pts.map(p => `${p} pts`),
      };
    },

    // alone? (see registry.js) the goal to beat
    soloGoal: 'Catch all 3 squawks, on average in under 0.6 seconds!',
    soloWin: st => st.pts[0] >= ROUNDS && st.total[0] <= 0.6 * ROUNDS,

    bot(st, s) {
      if (st.phase !== 'fire' || st.react[s] != null) return false;
      const delay = 0.22 + ((st.round * 7 + s * 13) % 10) / 22;   // different but steady per round
      return st.t - st.fired > delay;
    },

    // ---------------------------------------------------------------- 3D: a jungle clearing, the parrot on a branch above
    build3d(V, st) {
      const T = V.THREE, my = V.my;
      V.env('jungle', { sand: true, groundColor: '#86b85a', sandSize: [70, 46], shoreZ: -26, shadowBox: 9 });
      V.cam([0, 3.5, 12.4], [0, 2.45, -1.2], 40);
      // jungle all around (instanced), a big tree holding the branch
      const r = V.rand(3), ring = [], ferns = [], flowers = [], grass = [];
      for (let i = 0; i < 26; i++) { const a = -Math.PI * .95 + i / 25 * Math.PI * .9, R = 13 + r() * 7; ring.push([Math.cos(a) * R * 1.1, Math.sin(a) * R * .7 - 6, 5 + r() * 3.5, r() * 6]); }
      V.scatter('jungle-tree', ring.filter((_, i) => i % 3 === 0));
      V.scatter('jungle-fat', ring.filter((_, i) => i % 3 === 1));
      V.scatter('palm-lush', ring.filter((_, i) => i % 3 === 2).map(p => [p[0], p[1], p[2] * 1.2, p[3]]));
      for (let i = 0; i < 40; i++) { const x = (r() - .5) * 26, z = -6 + r() * 12; if (Math.abs(x) < 6.5 && z > -2.5) continue; ferns.push([x, z, .7 + r() * .7, r() * 6]); }
      V.scatter('fern', ferns);
      for (let i = 0; i < 30; i++) { const x = (r() - .5) * 22, z = -3 + r() * 9; if (Math.abs(x) < 5.6 && z > -1.5 && z < 3.5) continue; (i % 2 ? flowers : grass).push([x, z, .35 + r() * .4, r() * 6]); }
      V.scatter('flower-red', flowers.filter((_, i) => i % 2)); V.scatter('flower-yellow', flowers.filter((_, i) => !(i % 2))); V.scatter('grass-leafs', grass);
      V.scatter('bamboo', [[-9, -2, 3.6, 0], [-9.8, -1.2, 3.1, 1], [9.4, -1.6, 3.4, 2], [10.1, -.6, 2.9, 0]]);
      V.scatter('mushrooms', [[-6.4, 2.6, .55, 0], [6.8, 2.2, .5, 2]]);
      V.model('statue-head', { h: 2.4, x: -7.6, z: -3.5, ry: .5 });
      V.model('rock-b', { h: 1, x: 7.4, z: -2.4, ry: 1 });
      // the branch: a thick bough from the left tree, a trunk on the right
      const wood = V.mat('#7a4e2a'), woodL = V.mat('#956238');
      const bough = new T.Mesh(new T.CylinderGeometry(.26, .38, 12, 10), wood);
      bough.rotation.z = Math.PI / 2 + .04; bough.position.set(0, 3.35, -3.2); bough.castShadow = true; V.root.add(bough);
      for (const [x, h] of [[-6.2, 4.6], [6.3, 4.3]]) { const tr = new T.Mesh(new T.CylinderGeometry(.42, .62, h, 10), x < 0 ? wood : woodL); tr.position.set(x, h / 2, -3.3); tr.castShadow = true; V.root.add(tr); }
      V.scatter('bush-detailed', [[-6.2, -3.3, 2.2, 0, 4.1], [6.3, -3.3, 2, 1, 3.8], [-2.8, -3.2, .9, 2, 3.3], [3.1, -3.25, .8, 0, 3.3]]);
      // light shafts through the canopy + floating pollen
      const shaftMat = new T.MeshBasicMaterial({ color: '#fff6c8', transparent: true, opacity: .08, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
      my.shafts = [];
      for (let i = 0; i < 4; i++) { const m = new T.Mesh(new T.PlaneGeometry(1.6, 16), shaftMat); m.position.set(-5 + i * 3.4, 6, -5 + i % 2); m.rotation.z = .35; V.root.add(m); my.shafts.push(m); }
      // the parrot
      my.glow = V.glow('#fff3a0', 6, 0); my.glow.position.set(0, 4.3, -3.4); V.root.add(my.glow);
      my.parrot = V.pet('parrot', { h: 2.3 }); my.parrot.g.position.set(0, 3.55, -3.2); V.root.add(my.parrot.g);
      // players in a row facing the camera
      const n = st.n, gap = n <= 2 ? 3.4 : n === 3 ? 3 : 2.6;
      my.x = i => (i - (n - 1) / 2) * gap;
      my.A = Array.from({ length: n }, (_, i) => { const A = V.char(i); A.g.position.set(my.x(i), 0, 1.6); A.g.rotation.y = -my.x(i) * .05; V.root.add(A.g); return A; });
      // dizzy stars (three little 3D stars that circle a dizzy head)
      my.dz = my.A.map(A => { const g = new T.Group(); for (let k = 0; k < 3; k++) { const s = V.star('#ffd84a', .26); s.position.set(Math.cos(k * 2.1) * .45, 0, Math.sin(k * 2.1) * .45); g.add(s); } g.position.y = 2.0; g.visible = false; A.g.add(g); return g; });
      my.react = Array(n).fill(null); my.early = Array(n).fill(0); my.phase = ''; my.round = -1;
    },

    draw3d(V, st, v) {
      const my = V.my, t = v.t, n = st.n, P = my.parrot;
      const fired = st.phase === 'fire';
      const fakeOn = st.phase === 'wait' && st.fake && t >= st.fake && t < st.fake + 0.5;
      // the parrot: calm bob, twitch on the fake, big stretch + wing flaps on the SQUAWK
      const g = P.g, B = P.bones;
      g.position.y = 3.55 + Math.sin(V.time * 2.2) * .03;
      g.rotation.y = fired ? 0 : Math.sin(V.time * .9) * .35;
      g.rotation.x = V.damp(g.rotation.x, fakeOn ? .35 : fired ? -.18 : 0, 12);
      const sy = fired ? 1.18 + Math.sin(V.time * 38) * .05 : fakeOn ? 1.05 : 1;
      g.scale.set(V.damp(g.scale.x, 2 - sy, 14), V.damp(g.scale.y, sy, 14), V.damp(g.scale.z, 2 - sy, 14));
      const flap = fired ? Math.sin(V.time * 30) * .9 : fakeOn ? .3 + Math.sin(V.time * 16) * .3 : -.75 + Math.max(0, Math.sin(V.time * 1.3)) ** 12 * .4;
      if (P.ready && !my.base) my.base = { l: B['wing-left'] && B['wing-left'].rotation.z, r: B['wing-right'] && B['wing-right'].rotation.z, t: B.tail && B.tail.rotation.x };
      if (my.base) {
        if (B['wing-left']) B['wing-left'].rotation.z = my.base.l + flap;
        if (B['wing-right']) B['wing-right'].rotation.z = my.base.r - flap;
        if (B.tail) B.tail.rotation.x = my.base.t + (fired ? Math.sin(V.time * 20) * .3 : 0);
      }
      my.glow.material.opacity = V.damp(my.glow.material.opacity, fired ? .75 : 0, 10);
      my.shafts.forEach((m, i) => { m.material.opacity = .06 + Math.sin(V.time * .7 + i) * .025; });
      const head = [0, 5.6, -3.2];
      if (fired) V.label('bubble', 'SQUAWK!', [1.6, 5.7, -3.2], { cls: 'm3-bubble loud' });
      else if (fakeOn) V.label('bubble', '...?', [1.2, 5.3, -3.2], { cls: 'm3-bubble quiet' });
      V.hud.tag(`Round ${st.round + 1} / 3`, '#ffcc3d');
      V.hud.msg(st.phase === 'wait' ? 'Shhh… wait for the squawk…' : null);
      // one-shot effects when things change
      if (st.phase !== my.phase || st.round !== my.round) {
        if (st.phase === 'fire') { V.shake(.6); V.sparks(head, { n: 40, color: ['#ffe27a', '#fff', '#ff9a3d'], speed: 7, up: 2, life: .9, size: .8, gravity: 0 }); V.wave([0, 4.4, -3.1], '#fff3a0', { size: 9, vertical: true }); }
        if (st.phase === 'show') st.react.forEach((r, i) => { if (st.place && st.place[i] === 0) V.bits([my.x(i), 2.2, 1.6], { n: 30, speed: 3, up: 6 }); });
        if (st.phase === 'wait' && st.round !== my.round) my.react = Array(n).fill(null);
        my.phase = st.phase; my.round = st.round;
      }
      if (fakeOn && !my.fakeShown) { my.fakeShown = true; V.shake(.12); } else if (!fakeOn) my.fakeShown = false;
      for (let i = 0; i < n; i++) {
        const A = my.A[i], p = V.players[i];
        const dizzy = st.early[i] && (st.phase === 'wait' || (st.fired != null && t < st.fired + 0.45 && st.react[i] == null));
        my.dz[i].visible = !!dizzy;
        if (dizzy) { my.dz[i].rotation.y = V.time * 5; A.g.rotation.z = Math.sin(V.time * 9) * .12; } else A.g.rotation.z = V.damp(A.g.rotation.z, 0, 10);
        if (st.early[i] && !my.early[i]) { A.squash(-.25); V.pop('Too early!', [my.x(i), 2.4, 1.6], { cls: 'bad small' }); }
        my.early[i] = st.early[i];
        if (st.react[i] != null && my.react[i] == null) {
          A.play('jump', { once: true, speed: 1.4 }); A.squash(.35);
          V.sparks([my.x(i), 1, 1.6], { n: 14, color: p.color, speed: 3, up: 3, life: .6 });
        }
        my.react[i] = st.react[i];
        // animation per phase
        if (st.phase === 'show' && st.place && st.place[i] === 0) A.play('emote-yes');
        else if (st.phase === 'show' && st.react[i] == null) A.play('emote-no');
        else if (st.phase === 'wait' || (fired && st.react[i] == null)) A.play('idle');
        // labels: reaction time above, stars + key below
        const top = [my.x(i), 2.75, 1.6];
        if (st.react[i] != null) {
          const medal = st.phase === 'show' && st.place && st.place[i] != null ? `<span class="em">${['🥇', '🥈', '🥉', '🎖️'][st.place[i]]}</span> ` : '';
          V.label('rt' + i, `<span class="m3-chip pc big" style="--pc:${p.color}">${medal}<b>${st.react[i].toFixed(2)}s</b></span>`, top);
        } else if (st.phase === 'show') V.label('rt' + i, '<span class="m3-chip dim">zzz…</span>', top);
        const kx = V.keys[i] ? .45 : 0;
        V.label('pts' + i, `<span class="m3-chip gold"><i class="ic-star"></i><b>${st.pts[i]}</b></span>`, [my.x(i) + kx, 0, 1.6], { dy: 30 });
        V.keycap(i, [my.x(i) - .75, 0, 1.6], { dy: 30 });
      }
    },

    draw(g, st, v) {
      const t = v.t;
      D.scene(g, 'jungle', t);
      // the parrot's branch
      g.save(); g.strokeStyle = '#6b4220'; g.lineWidth = 22; g.lineCap = 'round';
      g.beginPath(); g.moveTo(250, 268); g.quadraticCurveTo(480, 248, 720, 262); g.stroke();
      g.strokeStyle = '#8b5a2b'; g.lineWidth = 10; g.beginPath(); g.moveTo(260, 262); g.quadraticCurveTo(480, 242, 710, 256); g.stroke(); g.restore();
      D.emoji(g, '🍃', 300, 250, 40, -.6); D.emoji(g, '🍃', 690, 246, 36, .5);
      const fired = st.phase !== 'wait';
      const fakeOn = st.phase === 'wait' && st.fake && t >= st.fake && t < st.fake + 0.5;
      const bob = Math.sin(t * 5) * 4;
      const size = fired && st.phase === 'fire' ? 170 + Math.sin(t * 40) * 6 : 140;
      if (st.phase === 'fire') D.glow(g, 480, 180, 170, '#fff3a0', .6);
      D.emoji(g, '🦜', 480, 185 + bob, size, fakeOn ? Math.sin(t * 30) * 0.2 : 0);
      if (st.phase === 'fire') {
        D.panel(g, 560, 66, 300, 94, { bg: 'rgba(255,255,255,.96)', border: '#ff5a6e', lw: 5, r: 40 });
        D.text(g, 'SQUAWK!', 710, 114, 44, '#ff5a6e');
        for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + t * 3; D.sparkle(g, 480 + Math.cos(a) * 120, 180 + Math.sin(a) * 80, 9, '#ffe27a', .9); }
      } else if (fakeOn) {
        D.panel(g, 580, 88, 150, 72, { bg: 'rgba(255,255,255,.9)', border: '#8c97b0', lw: 3, r: 30 });
        D.text(g, '...?', 655, 125, 34, '#8c97b0');
      } else if (st.phase === 'wait') {
        D.pill(g, 'Shhh... wait for it...', 480, 330, { size: 22 });
      }
      D.pill(g, `Round ${st.round + 1} / ${ROUNDS}`, 92, 30, { size: 18 });

      const xs = D.cols(st.n, 60, 900);
      xs.forEach((x, i) => {
        const p = v.players[i];
        const dizzy = st.early[i] && (st.phase === 'wait' || (fired && st.fired != null && t < st.fired + 0.45 && st.react[i] == null));
        const jump = st.react[i] != null && st.phase === 'fire' ? -10 : 0;
        D.avatar(g, p, x, 418 + jump, 46, v.keys[i], { rot: dizzy ? Math.sin(t * 12) * 0.4 : 0 });
        if (dizzy) D.emoji(g, '💫', x + Math.cos(t * 8) * 30, 370 + Math.sin(t * 8) * 8, 34);
        if (st.react[i] != null) {
          const medal = st.phase === 'show' && st.place && st.place[i] != null ? ['🥇', '🥈', '🥉', '🎖️'][st.place[i]] : '';
          D.pill(g, `${medal} ${st.react[i].toFixed(2)}s`, x, 346, { size: 20 });
        } else if (st.phase === 'show') {
          D.pill(g, 'zzz', x, 346, { size: 18, color: '#b8bfe6' });
        }
        D.pill(g, `${st.pts[i]} ⭐`, x, 522, { size: 16, color: '#ffe27a' });
      });
    },
  });

  function newRound(st, start) {
    st.phase = 'wait';
    st.fireAt = start + 1.6 + Math.random() * 2.6;
    st.fake = Math.random() < 0.6 ? start + 0.8 + Math.random() * (st.fireAt - start - 1.2) : 0;
    st.fakeDone = false;
    st.fired = null;
    st.react = Array(st.n).fill(null);
    st.early = Array(st.n).fill(0);
    st.place = null;
  }
})();
