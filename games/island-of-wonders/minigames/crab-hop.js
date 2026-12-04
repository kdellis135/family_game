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

    draw(g, st, v) {
      const t = v.t;
      D.bg(g, '#8fd8ff', '#d9f4ff');
      D.emoji(g, '☀️', 900, 40, 50);
      const lanes = D.lanes(st.n, 40, 540);
      lanes.forEach((L, s) => {
        const p = v.players[s];
        const ground = L.top + L.h - 18;
        const scale = Math.min(1, L.h / 125);
        // sea + sand
        g.fillStyle = '#4fc3f7'; g.fillRect(0, L.top + L.h * .3, 960, L.h * .3);
        g.fillStyle = '#ffe3a3'; g.fillRect(0, ground - 4, 960, L.top + L.h - ground + 4);
        g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(0, L.top + L.h - 2, 960, 2);
        // scrolling shells
        for (let k = 0; k < 6; k++) D.emoji(g, k % 2 ? '🐚' : '🌴', ((k * 190 - t * 120) % 1140 + 1140) % 1140 - 90, ground - (k % 2 ? 2 : 30 * scale), (k % 2 ? 20 : 46) * scale, 0, .8);
        // crabs
        st.crabs.forEach((c, i) => {
          const x = START_X - (t - c[0]) * c[1];
          if (x < -40 || x > 1000) return;
          const r = st.res[s][i];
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
        D.rrect(g, 8, L.top + 6, 150, 30, 12, 'rgba(255,255,255,.85)');
        D.text(g, `${p.avatar} ${st.score[s]} 🦀`, 82, L.top + 21, 18);
        if (v.keys[s]) { D.rrect(g, 60, ground - 30 * scale - 12, 44, 24, 8, '#fff', p.color, 3); D.text(g, v.keys[s], 82, ground - 30 * scale, 14); }
      });
      D.rrect(g, 380, 4, 200, 32, 14, 'rgba(255,255,255,.85)');
      D.text(g, `⏱ ${Math.max(0, Math.ceil(TIME - t))}`, 480, 21, 22);
    },
  });
})();
