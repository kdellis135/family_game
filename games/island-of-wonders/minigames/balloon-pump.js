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
