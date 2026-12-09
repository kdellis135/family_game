/* 🧭 TREASURE DIAL — timing stop. The needle spins: tap to stop it on the golden treasure zone! */
(function () {
  const { D } = MG;
  const ROUNDS = 3, SPEEDS = [200, 270, 340], ROUND_TIME = 5, ZONE = 14;

  const diff = (a, b) => { const d = Math.abs(((a - b) % 360 + 540) % 360 - 180); return d; };
  const angle = (st, s, t) => (st.a0[s] + SPEEDS[st.round] * (t - st.rs)) % 360;

  MiniGames.register({
    id: 'treasure-dial', name: 'Treasure Dial', icon: '🧭', kind: 'ffa', control: 'tap', maxTime: 30,
    howto: 'The needle spins round and round. Tap to STOP it on the gold treasure zone!',

    init(ctx) {
      const st = { n: ctx.n, round: 0, score: Array(ctx.n).fill(0), over: false };
      newRound(st, 0.3);
      return st;
    },

    input(st, s, down) {
      if (!down || st.phase !== 'spin' || st.stop[s] != null || st.t < st.rs) return;
      const a = angle(st, s, st.t);
      const d = diff(a, st.target);
      const pts = d <= 4 ? 120 : Math.max(0, Math.round(100 - d * 1.6));
      st.stop[s] = Math.round(a);
      st.pts[s] = pts;
      st.score[s] += pts;
      MG.sfx(st, pts >= 100 ? 'win' : pts >= 50 ? 'coin' : 'pop');
    },

    tick(st) {
      if (st.phase === 'spin') {
        if (st.stop.every(x => x != null) || st.t > st.rs + ROUND_TIME) {
          st.stop.forEach((x, s) => { if (x == null) st.pts[s] = 0; });
          st.phase = 'show'; st.showUntil = st.t + 1.5;
        }
      } else if (st.t >= st.showUntil) {
        if (st.round + 1 >= ROUNDS) st.over = true;
        else { st.round++; newRound(st, st.t + 0.3); }
      }
    },

    result(st) { return { scores: st.score.slice(), labels: st.score.map(s => `${s} pts`) }; },

    soloGoal: 'Score 180 points in 3 spins!',
    soloWin: st => st.score[0] >= 180,

    bot(st, s) {
      if (st.phase !== 'spin' || st.stop[s] != null || st.t < st.rs + 0.6) return false;
      return diff(angle(st, s, st.t), st.target) < 8 + s * 4;
    },

    // ---------------------------------------------------------------- 3D: golden compass dials in a moonlit treasure cove
    build3d(V, st) {
      const T = V.THREE, my = V.my, n = st.n;
      V.env('cove', { sea: true, sand: true, shoreZ: -6, shadowBox: 11, glint: .8 });
      V.cam([0, 2.9, 12.6], [0, 2.55, 0], 40);
      // cove walls, treasure and torches
      V.scatter('rock-tall', [[-11, -3, 7, .3], [11.5, -2.5, 6.5, 2.2], [-13, 1, 5, 1.4], [13.5, 1.5, 5.5, 4]]);
      V.scatter('rock-tall-b', [[-9, -5.5, 5.5, 2], [9.4, -5.2, 6, .5]]);
      V.scatter('rocks-sand', [[-7.4, 2.6, 1, 0], [7.6, 3, 1.1, 2]]);
      V.scatter('barrel', [[-8.2, -1, 1.1, .4], [-8.9, -.2, 1, 1.4]]);
      V.scatter('crate', [[8.4, -.6, 1, .3]]);
      V.model('ship-wreck', { h: 4, x: -16, z: -16, ry: .8 });
      V.model('flag-pirate', { h: 3.6, x: 8.3, z: -2.2, ry: -.3 });
      const coins = [], r = V.rand(8);
      for (let i = 0; i < 26; i++) { const x = (r() - .5) * 18, z = 1 + r() * 4.5; if (Math.abs(x) < 6 && z < 4) continue; coins.push([x, z, .22, r() * 6, .02]); }
      V.scatter('coin', coins);
      my.torches = [-6.6, 6.6].map(x => {
        const pole = new T.Mesh(new T.CylinderGeometry(.07, .1, 2.4, 8), V.mat('#5a3a20')); pole.position.set(x, 1.2, -1.2); pole.castShadow = true; V.root.add(pole);
        const cup = new T.Mesh(new T.CylinderGeometry(.22, .12, .25, 10), V.mat('#3a2a1a')); cup.position.set(x, 2.45, -1.2); V.root.add(cup);
        const fl = V.glow('#ffb347', 1.6, .9); fl.position.set(x, 2.75, -1.2); V.root.add(fl);
        const light = new T.PointLight('#ffa040', 6, 9, 1.6); light.position.set(x, 2.9, -1); V.root.add(light);
        return { fl, light, x };
      });
      // the dials
      const gap = n <= 2 ? 4.2 : n === 3 ? 3.7 : 3.05, R = n <= 2 ? 1.45 : n === 3 ? 1.35 : 1.18;
      my.R = R; my.x = i => (i - (n - 1) / 2) * gap; my.cy = 3.35;
      const faceTex = (() => {
        const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
        const gr = g.createRadialGradient(200, 190, 20, 256, 256, 256); gr.addColorStop(0, '#fffaf0'); gr.addColorStop(1, '#ead2a2');
        g.fillStyle = gr; g.beginPath(); g.arc(256, 256, 256, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#b58a4a'; g.lineCap = 'round';
        for (let k = 0; k < 72; k++) { const a = k / 72 * Math.PI * 2, big = k % 6 === 0; g.lineWidth = big ? 9 : 3; g.beginPath(); g.moveTo(256 + Math.sin(a) * (big ? 200 : 226), 256 - Math.cos(a) * (big ? 200 : 226)); g.lineTo(256 + Math.sin(a) * 244, 256 - Math.cos(a) * 244); g.stroke(); }
        g.globalAlpha = .18; g.fillStyle = '#8a5a20';
        for (let k = 0; k < 4; k++) { g.save(); g.translate(256, 256); g.rotate(k * Math.PI / 2); g.beginPath(); g.moveTo(0, -170); g.lineTo(26, 0); g.lineTo(0, 26); g.lineTo(-26, 0); g.fill(); g.restore(); }
        const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
      })();
      const gold = V.mat('#e8b23a', { phong: true, shine: 120, spec: '#fff2c0', emissive: '#5a3a00', ei: .5 }), wood = V.mat('#6b4524');
      my.D = Array.from({ length: n }, (_, i) => {
        const p = V.players[i], x = my.x(i), g = new T.Group(); g.position.set(x, my.cy, -.4); V.root.add(g);
        const rim = new T.Mesh(new T.TorusGeometry(R + .08, .12, 12, 48), gold); rim.castShadow = true; g.add(rim);
        const back = new T.Mesh(new T.CylinderGeometry(R + .1, R + .1, .16, 48).rotateX(Math.PI / 2), gold); back.position.z = -.1; back.castShadow = true; g.add(back);
        const face = new T.Mesh(new T.CircleGeometry(R, 48), new T.MeshLambertMaterial({ map: faceTex, emissive: '#ffffff', emissiveMap: faceTex, emissiveIntensity: .55 })); face.position.z = .0; g.add(face);
        const zone = new T.Mesh(new T.RingGeometry(R * .18, R * .97, 24, 1, 0, 1), new T.MeshBasicMaterial({ color: '#ffc928', transparent: true, opacity: .9 })); zone.position.z = .01; g.add(zone);
        const core = new T.Mesh(new T.RingGeometry(R * .18, R * .97, 8, 1, 0, 1), new T.MeshBasicMaterial({ color: '#ff8a00' })); core.position.z = .015; g.add(core);
        const needle = new T.Group(); needle.position.z = .08; g.add(needle);
        const nm = V.mat(p.color, { phong: true, shine: 80, emissive: true, ei: .2 });
        const bar = new T.Mesh(V.box(.16, R * .92, .08, .04), nm); bar.position.y = R * .42; bar.castShadow = true; needle.add(bar);
        const tip = new T.Mesh(new T.ConeGeometry(.15, .3, 4), nm); tip.position.y = R * .9; needle.add(tip);
        const hub = new T.Mesh(new T.SphereGeometry(.18, 16, 12), gold); hub.position.z = .1; g.add(hub);
        const jewel = V.model('jewel', { h: .55, parent: g }); jewel.castShadow = false;
        jewel.material = my.jewelMat || (my.jewelMat = new T.MeshPhongMaterial({ vertexColors: true, color: '#9fe8ff', emissive: '#2a9cff', emissiveIntensity: .7, shininess: 120, specular: '#ffffff' }));
        const jg = V.glow('#8fe8ff', 1.6, .6); g.add(jg);
        const halo = V.glow('#ffe27a', R * 4, 0); halo.position.z = -.3; g.add(halo);
        const post = new T.Mesh(new T.CylinderGeometry(.13, .17, my.cy, 8), wood); post.position.set(x, my.cy / 2, -.65); post.castShadow = true; V.root.add(post);
        const A = V.char(i, { scale: .9 }); A.g.position.set(x - R * .55, 0, 1.15); A.g.rotation.y = .25; V.root.add(A.g);
        const chest = V.model('chest', { h: .75, x: x + R * .55, z: 1.2, ry: -.3 });
        return { g, zone, core, needle, jewel, jg, halo, A, chest, x, stop: null, round: -1 };
      });
    },

    draw3d(V, st, v) {
      const my = V.my, t = v.t, R = my.R, rad = a => a * Math.PI / 180;
      V.hud.tag(`Round ${st.round + 1} / ${ROUNDS}`, '#ffcc3d');
      my.torches.forEach((T, k) => { const f = 1 + Math.sin(V.time * 13 + k * 2) * .08 + Math.sin(V.time * 7.3 + k) * .06; T.fl.scale.setScalar(1.6 * f); T.light.intensity = 6 * f; });
      my.D.forEach((D, s) => {
        const p = V.players[s];
        // the gold zone, centred on the target (0° = up, clockwise)
        const th = Math.PI / 2 - rad(st.target);
        if (D.tgt !== st.target) {
          D.tgt = st.target;
          D.zone.geometry.dispose(); D.zone.geometry = new V.THREE.RingGeometry(R * .18, R * .97, 24, 1, th - rad(ZONE), rad(ZONE * 2));
          D.core.geometry.dispose(); D.core.geometry = new V.THREE.RingGeometry(R * .18, R * .97, 8, 1, th - rad(4), rad(8));
        }
        const jr = R + .48;
        D.jewel.position.set(Math.cos(th) * jr, Math.sin(th) * jr - .25, .1); D.jewel.rotation.y = V.time * 2;
        D.jg.position.set(Math.cos(th) * jr, Math.sin(th) * jr, .05); D.jg.material.opacity = .45 + .25 * Math.sin(V.time * 4);
        const a = st.stop[s] != null ? st.stop[s] : (st.phase === 'spin' && t >= st.rs ? angle(st, s, t) : st.a0[s]);
        D.needle.rotation.z = -rad(a);
        // stopped this round: effects once
        const stopped = st.stop[s] != null;
        if (D.round !== st.round) { D.round = st.round; D.done = false; }
        if (stopped && !D.done) {
          D.done = true;
          const pts = st.pts[s] || 0, at = [D.x + Math.sin(rad(a)) * R * .8, my.cy + Math.cos(rad(a)) * R * .8, -.2];
          if (pts >= 100) { V.sparks(at, { n: 36, color: ['#ffe27a', '#fff', '#ffb000'], speed: 5, up: 3, life: 1, size: .8 }); V.bits([D.x + R * .55, 1, 1.2], { n: 26, colors: ['#ffcf4a', '#ffe9a0', '#e0a020'], speed: 2.5, up: 6, life: 1.6 }); V.shake(.25); D.A.play('emote-yes'); }
          else if (pts >= 50) { V.sparks(at, { n: 18, color: ['#ffe27a', '#fff'], speed: 3.5, up: 2, life: .8 }); D.A.play('jump', { once: true }); }
          else { V.sparks(at, { n: 8, color: '#9fb0ff', speed: 2, up: 1, life: .6 }); D.A.play('emote-no', { once: true }); }
          D.A.squash(.2);
        }
        if (st.phase === 'spin' && !stopped && D.A.cur !== 'idle') D.A.play('idle');
        D.halo.material.opacity = V.damp(D.halo.material.opacity, stopped && st.pts[s] >= 120 ? .6 + .2 * Math.sin(V.time * 6) : 0, 8);
        D.g.position.y = my.cy + (stopped && st.pts[s] >= 120 ? Math.abs(Math.sin(V.time * 8)) * .05 : 0);
        if (stopped || st.phase === 'show') {
          const pts = st.pts[s] || 0;
          const msg = pts >= 120 ? 'PERFECT!' : pts >= 80 ? 'Great!' : pts >= 40 ? 'Good' : pts > 0 ? 'Close!' : 'Oops!';
          V.label('res' + s, `<span class="m3-chip pc big ${pts >= 80 ? 'gold' : ''}" style="--pc:${p.color}">${msg} <b>+${pts}</b></span>`, [D.x, my.cy - R * .52, .3]);
        }
        V.label('sc' + s, `<span class="m3-chip gold"><b>${st.score[s]}</b> pts${V.kbd(s)}</span>`, [D.x, 0, 1.3], { dy: 30 });
      });
    },

    draw(g, st, v) {
      const t = v.t;
      D.scene(g, 'cove', t);
      D.pill(g, `Round ${st.round + 1} / ${ROUNDS}`, 92, 28, { size: 18 });
      const xs = D.cols(st.n, 20, 940);
      const R = Math.min(110, (920 / st.n) / 2 - 18);
      xs.forEach((x, s) => {
        const p = v.players[s];
        const cy = 270;
        // dial body
        g.save();
        g.shadowColor = 'rgba(0,0,20,.5)'; g.shadowBlur = 24; g.shadowOffsetY = 10;
        const rim = g.createLinearGradient(0, cy - R - 14, 0, cy + R + 14); rim.addColorStop(0, '#ffd86a'); rim.addColorStop(.5, '#c98a1c'); rim.addColorStop(1, '#7a4a10');
        g.beginPath(); g.arc(x, cy, R + 14, 0, Math.PI * 2); g.fillStyle = rim; g.fill();
        g.shadowColor = 'transparent';
        const face = g.createRadialGradient(x - R * .3, cy - R * .3, R * .1, x, cy, R); face.addColorStop(0, '#fffaf0'); face.addColorStop(1, '#efdcb0');
        g.beginPath(); g.arc(x, cy, R, 0, Math.PI * 2); g.fillStyle = face; g.fill();
        // gold zone (angles: 0 = up, clockwise)
        const toRad = a => (a - 90) * Math.PI / 180;
        g.beginPath(); g.moveTo(x, cy);
        g.arc(x, cy, R, toRad(st.target - ZONE), toRad(st.target + ZONE)); g.closePath();
        g.fillStyle = '#ffc928'; g.fill();
        g.beginPath(); g.moveTo(x, cy);
        g.arc(x, cy, R, toRad(st.target - 4), toRad(st.target + 4)); g.closePath();
        g.fillStyle = '#ff8a00'; g.fill();
        for (let k = 0; k < 12; k++) {
          const a = toRad(k * 30);
          g.strokeStyle = '#c9a66b'; g.lineWidth = 3;
          g.beginPath(); g.moveTo(x + Math.cos(a) * R * .85, cy + Math.sin(a) * R * .85); g.lineTo(x + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke();
        }
        D.glow(g, x + Math.cos(toRad(st.target)) * (R + 30), cy + Math.sin(toRad(st.target)) * (R + 30), 30, '#9fe8ff', .5 + .3 * Math.sin(t * 4));
        D.sprite(g, 'jewel', x + Math.cos(toRad(st.target)) * (R + 30), cy + Math.sin(toRad(st.target)) * (R + 30), 40);
        // needle
        const a = st.stop[s] != null ? st.stop[s] : (st.phase === 'spin' && t >= st.rs ? angle(st, s, t) : st.a0[s]);
        g.strokeStyle = p.color; g.lineWidth = 8; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, cy); g.lineTo(x + Math.cos(toRad(a)) * R * .92, cy + Math.sin(toRad(a)) * R * .92); g.stroke();
        g.beginPath(); g.arc(x, cy, 14, 0, Math.PI * 2); g.fillStyle = p.color; g.fill();
        g.restore();
        D.avatar(g, p, x, 70 + 6, 30, null);
        if (st.stop[s] != null || st.phase === 'show') {
          const pts = st.pts[s] || 0;
          const msg = pts >= 120 ? 'PERFECT!' : pts >= 80 ? 'Great!' : pts >= 40 ? 'Good' : pts > 0 ? 'Close!' : 'Oops!';
          if (pts >= 120) D.glow(g, x, cy, R, '#ffe27a', .7);
          D.panel(g, x - 72, cy - 22, 144, 44, { border: p.color, lw: 3 });
          D.text(g, `${msg} +${pts}`, x, cy + 1, 19, pts >= 80 ? '#ffe27a' : '#ffffff');
        }
        D.sprite(g, 'chest', x, 452, 64);
        D.pill(g, `${st.score[s]} pts`, x, 500, { size: 18, color: '#ffe27a' });
        if (v.keys[s]) D.key(g, v.keys[s], x + 70, 500, p.color);
      });
    },
  });

  function newRound(st, start) {
    st.phase = 'spin';
    st.rs = start;
    st.target = Math.round(Math.random() * 360);
    st.a0 = Array.from({ length: st.n }, () => Math.round(Math.random() * 360));
    st.stop = Array(st.n).fill(null);
    st.pts = Array(st.n).fill(null);
  }
})();
