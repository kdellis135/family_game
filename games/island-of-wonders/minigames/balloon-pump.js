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

    draw(g, st, v) {
      const t = v.t;
      D.bg(g, '#9fe0ff', '#e9f9ff');
      for (let i = 0; i < 5; i++) D.emoji(g, '☁️', ((i * 230 + t * 20) % 1100) - 70, 50 + (i % 2) * 50, 60, 0, .8);
      g.fillStyle = '#7bd44f'; g.fillRect(0, 470, 960, 70);
      const left = Math.max(0, TIME - t);
      D.text(g, `⏱ ${Math.ceil(left)}`, 940, 28, 28, '#23304a', 'right');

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
          g.beginPath(); g.ellipse(x, by, r * 0.9, r, 0, 0, Math.PI * 2);
          g.fillStyle = p.color; g.fill();
          g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.15)'; g.stroke();
          g.beginPath(); g.ellipse(x - r * .35, by - r * .4, r * .18, r * .28, -0.5, 0, Math.PI * 2);
          g.fillStyle = 'rgba(255,255,255,.55)'; g.fill();
          g.restore();
          if (z > 80) D.emoji(g, '😬', x, by, r * 0.6);
        } else {
          const since = t - st.pop[i];
          if (since < 0.6) D.emoji(g, '💥', x, by, 120 + since * 120);
          D.emoji(g, '🎉', x, 160 + Math.sin(t * 4) * 6, 70);
          D.text(g, ['1st!', '2nd!', '3rd!', '4th!'][st.place[i]], x, 230, 34, p.color, 'center', '#fff');
        }
        // pump
        D.rrect(g, x - 18, 410, 36, 50, 8, '#8c97b0');
        const pressed = st.last[i] >= 0 && st.t - st.last[i] < 0.08;
        D.rrect(g, x - 4, 380 + (pressed ? 14 : 0), 8, 32, 4, '#5b6888');
        D.rrect(g, x - 26, 376 + (pressed ? 14 : 0), 52, 10, 5, '#5b6888');
        D.avatar(g, p, x, 485, 26, null);
        if (v.keys[i]) { D.rrect(g, x - 30, 512, 60, 24, 8, '#fff', p.color, 3); D.text(g, v.keys[i], x, 524, 15); }
      });
    },
  });
})();
