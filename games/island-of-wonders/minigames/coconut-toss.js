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
