/* 🛶 RAFT RALLY — CO-OP. The whole family rows the raft to the island before the storm! Row at the same time for a boost. */
(function () {
  const { D } = MG;
  const TIME = 20, GAP = 0.2, SYNC = 0.1;

  MiniGames.register({
    id: 'raft-rally', name: 'Raft Rally', icon: '🛶', kind: 'coop', control: 'mash', maxTime: TIME + 2,
    pressSound: 'splash',
    howto: 'Tap your key to ROW! Everybody rows together. Row at the SAME time as someone for a SYNC boost!',

    init(ctx) {
      const n = ctx.n;
      return {
        n, prog: 0, goal: (ctx.boss ? 72 : 62) * n, boss: !!ctx.boss,
        last: Array(n).fill(-9), syncs: 0, syncT: -9, over: false, win: false,
      };
    },

    input(st, s, down) {
      if (!down || st.over || st.t - st.last[s] < GAP) return;
      let gain = 1;
      if (st.n > 1 && st.last.some((l, i) => i !== s && st.t - l < SYNC)) { gain = 1.5; st.syncs++; st.syncT = st.t; }
      st.last[s] = st.t;
      st.prog = Math.min(st.goal, st.prog + gain);
      if (st.prog >= st.goal) { st.over = true; st.win = true; MG.sfx(st, 'win'); }
    },

    tick(st) {
      if (st.t >= TIME && !st.over) { st.over = true; st.win = false; MG.sfx(st, 'splash'); }
    },

    result(st) {
      return st.win
        ? { win: true, text: `Land ho! You made it with ${Math.ceil(TIME - st.t)} seconds to spare!` }
        : { win: false, text: `So close! ${Math.round(st.prog / st.goal * 100)}% of the way there.` };
    },

    bot(st, s) { return ((st.t + s * 0.05) % 0.28) < 0.12; },

    // ---------------------------------------------------------------- 3D: the family rows a log raft towards an island, a storm cloud chasing
    build3d(V, st) {
      const T = V.THREE, my = V.my, n = st.n;
      my.E = V.env('sea', { sea: true, shoreZ: 26, seaFront: true, shadowBox: 9, glint: .9 });
      V.cam([-2.2, 4.3, 11.8], [1.4, 1.2, -1.2], 40);
      // the island we row to (moves closer as we go)
      const isl = new T.Group(); V.root.add(isl); my.isl = isl;
      const mound = new T.Mesh(new T.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), V.mat('#e9c784')); mound.scale.set(9, 1.6, 5); mound.position.y = -.4; isl.add(mound);
      const grass = new T.Mesh(new T.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), V.mat('#5fbf5a')); grass.scale.set(6, 1.6, 3.4); grass.position.set(.6, -.05, -.6); isl.add(grass);
      V.model('palm', { h: 6, x: -2.6, y: .8, z: .4, ry: .4, parent: isl });
      V.model('palm-bend', { h: 5, x: 1.4, y: 1, z: 1, ry: 2.4, parent: isl });
      V.model('palm', { h: 5.4, x: 3.8, y: .7, z: -.6, ry: 1.4, parent: isl });
      V.model('hut', { h: 2.6, x: 1.5, y: 1.3, z: -1.2, ry: -.6, parent: isl });
      V.model('dock', { h: .9, x: -5, y: -.3, z: 2.6, ry: 1.57, parent: isl });
      // the raft: logs tied with rope, a little mast and sail
      const raft = new T.Group(); V.root.add(raft); my.raft = raft;
      const L = Math.max(5.2, n * 1.75 + 1.4); my.L = L;
      const logs = [];
      for (let k = 0; k < 5; k++) logs.push({ g: new T.CylinderGeometry(.27, .27, L + (k % 2) * .3, 10), c: k % 2 ? '#b07a40' : '#9a6634', p: [0, 0, -1.1 + k * .55], r: [0, 0, Math.PI / 2] });
      for (const x of [-L / 2 + .5, 0, L / 2 - .5]) logs.push({ g: new T.TorusGeometry(.33, .05, 6, 14), c: '#d8c08a', p: [x, 0, -1.1], r: [0, Math.PI / 2, 0], s: [1, 1, 1] }, { g: new T.BoxGeometry(.08, .06, 2.4), c: '#d8c08a', p: [x, .27, 0] });
      const raftMesh = new T.Mesh(V.merge(logs), V.mat('#ffffff', { vc: true })); raftMesh.castShadow = true; raftMesh.receiveShadow = true; raft.add(raftMesh);
      const mast = new T.Mesh(new T.CylinderGeometry(.07, .09, 3.6, 8), V.mat('#7a5229')); mast.position.set(-L / 2 + .45, 1.9, -.9); mast.castShadow = true; raft.add(mast);
      const sail = new T.Mesh(new T.PlaneGeometry(1.5, 2), new T.MeshLambertMaterial({ color: '#fff6e0', emissive: '#6a5a40', emissiveIntensity: .35, side: T.DoubleSide })); sail.position.set(-L / 2 + 1.25, 2.3, -.9); sail.castShadow = true; raft.add(sail); my.sail = sail;
      const flag = new T.Mesh(new T.PlaneGeometry(.6, .35), new T.MeshLambertMaterial({ color: '#ff5a6e', side: T.DoubleSide })); flag.position.set(-L / 2 + .75, 3.55, -.9); raft.add(flag); my.flag = flag;
      // the rowers, sitting along the raft facing the island, each with an oar on the near side
      const oarGeo = V.merge([{ g: new T.CylinderGeometry(.04, .04, 2.2, 6), c: '#8a5a2b', p: [0, -1.1, 0] }, { g: new T.BoxGeometry(.06, .55, .26), c: '#c48a4a', p: [0, -2.1, 0] }], 'oar');
      my.R = Array.from({ length: n }, (_, i) => {
        const x = n === 1 ? .3 : -L / 2 + 1.45 + i * (L - 2.4) / (n - 1);
        const A = V.char(i, { base: 'sit', anim: 'sit', ring: false }); A.g.position.set(x, .26, .15); A.g.rotation.y = Math.PI / 2 - .25; raft.add(A.g);
        const pivot = new T.Group(); pivot.position.set(x + .15, .75, .95); raft.add(pivot);
        const oar = new T.Mesh(oarGeo, V.mat('#ffffff', { vc: true })); oar.castShadow = true; pivot.add(oar);
        return { A, pivot, x, last: -9 };
      });
      // the storm: dark clouds that creep in from the left, rain, lightning
      my.storm = [];
      const cl = V.THREE;
      for (let k = 0; k < 7; k++) {
        const c = new cl.Sprite(new cl.SpriteMaterial({ map: my.E.clouds ? my.E.clouds[0].material.map : null, color: '#4a5578', transparent: true, opacity: .95, depthWrite: false, fog: false }));
        const w = 9 + (k % 3) * 3; c.scale.set(w, w * .5, 1); c.userData.o = [k * 2.6 - 9, 7.5 + (k % 2) * 1.4, -6 - (k % 3) * 2]; V.root.add(c); my.storm.push(c);
      }
      const rn = 220, rpos = new Float32Array(rn * 6), r = V.rand(2);
      my.rain = { n: rn, seed: Array.from({ length: rn }, () => [r() * 16, r() * 9, r() * 8 - 6, r()]) };
      const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.BufferAttribute(rpos, 3));
      my.rainLines = new T.LineSegments(rg, new T.LineBasicMaterial({ color: '#b9cdf0', transparent: true, opacity: .55, fog: false })); my.rainLines.frustumCulled = false; V.root.add(my.rainLines);
      my.bolt = new T.Mesh(new T.PlaneGeometry(.9, 7), new T.MeshBasicMaterial({ color: '#fff6a8', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      V.root.add(my.bolt);
      my.flow = 0; my.syncT = -9; my.hemi0 = my.E.hemi.intensity; my.sun0 = my.E.sun.intensity;
    },

    draw3d(V, st, v) {
      const T = V.THREE, my = V.my, t = v.t;
      const frac = st.prog / st.goal, storm = st.boss ? .85 : Math.min(1, t / TIME) * .6;
      V.hud.timer(TIME - t);
      V.hud.tag(st.boss ? 'TEAM BOSS' : 'TEAM GAME', '#ffcc3d');
      V.hud.meter({ icon: '🛶', end: '🏝️', frac, color: '#3ee08b', marker: '', label: Math.round(frac * 100) + '%' });
      // moving water + the raft
      const rowing = t - Math.max(...st.last) < .3;
      const speed = 1.1 + frac * .4 + (rowing ? 2.4 : 0);
      my.spd = V.damp(my.spd || 1, speed, 3);
      my.flow += my.spd * V.dt; my.E.sea.material.uniforms.flow.value = my.flow;
      const raft = my.raft;
      raft.position.set(-1.6 + frac * 2.4, .08 + Math.sin(V.time * 1.8) * .07, 0);
      raft.rotation.z = Math.sin(V.time * 1.3) * .035 + (rowing ? -.02 : 0); raft.rotation.x = Math.sin(V.time * 1.7 + 1) * .03;
      my.sail.scale.x = 1 + Math.sin(V.time * 2) * .05; my.flag.rotation.y = Math.sin(V.time * 6) * .3;
      // wake behind the raft
      if (Math.random() < my.spd * V.dt * 6) V.bits([raft.position.x - my.L / 2 - .2, .05, (Math.random() - .5) * 2.4], { kind: 'drop', n: 2, colors: ['#ffffff', '#d8f4ff'], speed: .6, up: .8, life: .7, size: .8, floor: -.1 });
      // the island comes closer
      my.isl.position.set(36 - frac * 24, 0, -34 + frac * 22);
      my.isl.scale.setScalar(.8 + frac * .35);
      // rowers
      my.R.forEach((R, s) => {
        const since = t - st.last[s], row = since < .35 ? Math.sin(Math.min(1, since / .35) * Math.PI) : 0;
        R.pivot.rotation.set(-.5 - row * .25, 0, .35 - row * 1.1);
        R.A.body.rotation.z = -row * .15;
        if (st.last[s] !== R.last && st.last[s] > -1) {
          R.last = st.last[s];
          const at = new T.Vector3(); R.pivot.localToWorld(at.set(0, -2.1, 0)); at.y = .05;
          V.bits(at, { kind: 'drop', n: 7, colors: ['#ffffff', '#bfeaff', '#7fd0ff'], speed: 1.8, up: 2.6, life: .6, size: .9, floor: -.1 });
          R.A.squash(.12);
        }
        V.label('k' + s, V.kbd(s) ? `<span class="m3-key">${V.kbd(s)}</span>` : '', [raft.position.x + R.x, 0, 1.6], { dy: 10 });
      });
      if (st.syncT > my.syncT && t - st.syncT < .5 && V.time - (my.syncPop || 0) > .45) { my.syncT = st.syncT; my.syncPop = V.time; V.pop('SYNC! ×1.5', [raft.position.x, 3.2, 0], { cls: 'great' }); V.sparks([raft.position.x, 2, 0], { n: 18, color: ['#ffe066', '#fff'], speed: 4, up: 2, life: .7 }); }
      // storm: clouds creep in from the left, the sky darkens, rain and lightning
      const sx = -12.5 + storm * 10 + Math.sin(V.time * .3) * .5;
      my.storm.forEach((c, k) => { const o = c.userData.o; c.position.set(sx + o[0] * .55, o[1] + Math.sin(V.time * .5 + k) * .2, o[2]); c.material.opacity = .6 + storm * .4; });
      const E = my.E, k = storm;
      E.sea.material.uniforms.storm.value = k * .55;
      E.hemi.intensity = my.hemi0 * (1 - k * .45); E.sun.intensity = my.sun0 * (1 - k * .5);
      E.sky.uniforms.top.value.set('#2c86dc').lerp(new T.Color('#2a3350'), k); E.sky.uniforms.hor.value.set('#c8ecff').lerp(new T.Color('#7d8aa8'), k);
      const pos = my.rainLines.geometry.attributes.position;
      my.rain.seed.forEach((r, i) => {
        const y = 7 - ((V.time * 9 + r[1] * 3) % 8), x = sx - 4 + r[0] * .9 + (7 - y) * .15;
        pos.setXYZ(i * 2, x, y, r[2]); pos.setXYZ(i * 2 + 1, x - .08, y - .45, r[2]);
      });
      pos.needsUpdate = true; my.rainLines.material.opacity = .25 + k * .5;
      const flash = Math.sin(t * 2.3) > .97;
      my.bolt.material.opacity = flash ? .9 : V.damp(my.bolt.material.opacity, 0, 14);
      if (flash) { my.bolt.position.set(sx + 1, 3.5, -5); my.bolt.rotation.z = Math.sin(t * 7) * .3; E.hemi.intensity += .8; if (!my.flashed) { my.flashed = true; V.shake(.12); } } else my.flashed = false;
    },

    draw(g, st, v) {
      const t = v.t;
      const frac = st.prog / st.goal;
      const storm = Math.min(1, t / TIME);
      D.scene(g, 'sea', t, { storm: st.boss ? .8 : storm * .5 });
      // storm cloud chasing from the left
      const sx = -40 + storm * 260, cw = 230 + storm * 60;
      for (let i = 0; i < 26; i++) { g.strokeStyle = 'rgba(150,180,230,.45)'; g.lineWidth = 2; const rx = sx - 110 + (i * 37) % 230, ry = 150 + ((t * 320 + i * 53) % 190); g.beginPath(); g.moveTo(rx, ry); g.lineTo(rx - 7, ry + 16); g.stroke(); }
      const flash = Math.sin(t * 2.3) > .97;
      if (flash) { g.strokeStyle = '#fff6a8'; g.lineWidth = 4; g.beginPath(); g.moveTo(sx + 10, 140); g.lineTo(sx - 12, 200); g.lineTo(sx + 6, 205); g.lineTo(sx - 18, 270); g.stroke(); }
      D.cloud(g, sx - 40, 120, cw, .95, '#4a5578');
      D.cloud(g, sx + 30, 95, cw * .8, .95, flash ? '#8a96c0' : '#5d6990');
      // the island on the right gets closer
      const ix = 1080 - frac * 260;
      g.fillStyle = '#e9c784'; g.beginPath(); g.ellipse(ix, 336, 170, 34, 0, Math.PI, 0); g.fill();
      g.fillStyle = '#5fbf5a'; g.beginPath(); g.ellipse(ix + 10, 322, 120, 26, 0, Math.PI, 0); g.fill();
      D.palm(g, ix - 50, 326, 150, t, { lean: -.25 });
      D.palm(g, ix + 40, 320, 120, t, { lean: .3 });
      D.sprite(g, 'hut', ix + 100, 300, 70);
      D.sea(g, 330, t, { light: '#47c6ee', deep: '#135fb8' });
      const speed = 60 + frac * 20 + (t - Math.max(...st.last) < 0.3 ? 160 : 0);
      v.local.wx = (v.local.wx || 0) + speed * (1 / 60);
      for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) {
        const x = ((i * 130 - v.local.wx * (1 + r * .3)) % 1170 + 1170) % 1170 - 100;
        g.fillStyle = 'rgba(255,255,255,.35)';
        g.beginPath(); g.ellipse(x, 360 + r * 48, 34, 6, 0, 0, Math.PI * 2); g.fill();
      }
      // raft
      const rx = 300 + frac * 120, ry = 380 + Math.sin(t * 3) * 5;
      D.shadow(g, rx, ry + 38, 380, .35);
      const wood = g.createLinearGradient(0, ry, 0, ry + 34); wood.addColorStop(0, '#d39a5a'); wood.addColorStop(1, '#7a5229');
      D.rrect(g, rx - 170, ry, 340, 34, 12, wood, '#5e3d1e', 4);
      for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(70,40,15,.55)'; g.fillRect(rx - 165 + k * 56, ry + 4, 4, 26); }
      g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(rx - 160, ry + 3, 320, 3);
      const xs = D.cols(st.n, rx - 160, rx + 160);
      xs.forEach((x, s) => {
        const p = v.players[s];
        const rowing = t - st.last[s] < 0.18;
        // oar
        g.strokeStyle = '#7a5229'; g.lineWidth = 6; g.lineCap = 'round';
        const a = rowing ? 0.9 : 0.2;
        g.beginPath(); g.moveTo(x, ry - 4); g.lineTo(x - Math.cos(a) * 70, ry + Math.sin(a) * 60); g.stroke();
        D.avatar(g, p, x, ry - 26, 24, null, { rot: rowing ? -0.15 : 0 });
        if (rowing) D.emoji(g, '💦', x - 70, ry + 58, 24);
        if (v.keys[s]) D.key(g, v.keys[s], x, ry + 56, p.color);
      });
      if (t - st.syncT < 0.5) D.text(g, 'SYNC! ×1.5', rx, ry - 90 - (t - st.syncT) * 40, 30, '#ffe066', 'center', '#23304a');
      // progress bar
      D.panel(g, 160, 14, 640, 44);
      D.bar(g, 172, 26, 616, 20, frac, '#3ee08b');
      D.emoji(g, '🛶', 172 + 616 * frac, 36, 30);
      D.emoji(g, '🏝️', 822, 36, 30);
      D.timer(g, TIME - t, 890, 36);
      D.pill(g, 'TEAM GAME', 82, 36, { size: 16, color: '#ffe27a' });
    },
  });
})();
