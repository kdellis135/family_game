/* 🐙 TICKLE THE KRAKEN — BOSS (co-op). A tentacle pops up in front of you: tap to tickle it! Cheer up the Kraken together. */
(function () {
  const { D } = MG;
  const TIME = 26, UP = 1.25, PER = 10, MISS = 4;

  const nextSpawn = t => +(t + 0.5 + Math.random() * 1.5).toFixed(2);

  MiniGames.register({
    id: 'kraken-tickle', name: 'Tickle the Kraken', icon: '🐙', kind: 'coop', boss: true, control: 'tap', maxTime: TIME + 2,
    pressSound: 'tick',
    howto: 'When a tentacle pops up in front of YOU, tap your key to tickle it! Make the Kraken giggle!',

    init(ctx) {
      const n = ctx.n;
      const max = 5 * n * PER;
      return {
        n, grumpy: max, max, over: false, win: false,
        up: Array.from({ length: n }, (_, s) => 1 + s * 0.35 + Math.random() * 0.6),   // when the tentacle pops up
        tick: Array(n).fill(0),      // 1 = tickled this time
        tickT: Array(n).fill(-9), splashT: Array(n).fill(-9), tickles: Array(n).fill(0),
      };
    },

    input(st, s, down) {
      if (!down || st.over) return;
      const a = st.t - st.up[s];
      if (a >= 0 && a <= UP && !st.tick[s]) {
        st.tick[s] = 1; st.tickT[s] = st.t; st.tickles[s]++;
        st.grumpy = Math.max(0, st.grumpy - PER);
        MG.sfx(st, 'giggle');
        if (st.grumpy <= 0) { st.over = true; st.win = true; MG.sfx(st, 'win'); }
      } else if (a < 0 || a > UP) st.splashT[s] = st.t;
    },

    tick(st) {
      if (st.over) return;
      for (let s = 0; s < st.n; s++) {
        if (st.t > st.up[s] + UP + (st.tick[s] ? 0.3 : 0)) {
          if (!st.tick[s]) { st.grumpy = Math.min(st.max, st.grumpy + MISS); MG.sfx(st, 'grumble'); }
          st.tick[s] = 0;
          st.up[s] = nextSpawn(st.t);
        }
      }
      if (st.t >= TIME) { st.over = true; st.win = false; }
    },

    result(st) {
      const pct = Math.round((1 - st.grumpy / st.max) * 100);
      return st.win ? { win: true, text: 'The Kraken is giggling! 🐙💕' } : { win: false, text: `The Kraken is ${pct}% happier. Almost!` };
    },

    bot(st, s) {
      const a = st.t - st.up[s];
      return a > 0.25 + s * 0.1 && a < UP && !st.tick[s];
    },

    draw(g, st, v) {
      const t = v.t;
      const mood = 1 - st.grumpy / st.max;
      D.bg(g, '#3b2a7a', '#1b6fa8');
      for (let i = 0; i < 20; i++) D.emoji(g, '✨', (i * 97) % 960, (i * 53) % 120, 10, 0, .3 + .3 * Math.sin(t * 2 + i));
      // kraken
      const kx = 480, ky = 150 + Math.sin(t * 1.5) * 8;
      g.save(); g.globalAlpha = 1;
      D.emoji(g, '🐙', kx, ky, 190 + (st.win ? Math.sin(t * 10) * 10 : 0), Math.sin(t) * 0.05);
      g.restore();
      D.emoji(g, mood > .8 ? '😆' : mood > .5 ? '🙂' : mood > .25 ? '😐' : '😠', kx + 95, ky - 60, 54);
      if (t - Math.max(...st.tickT) < 0.6) D.text(g, 'hee hee!', kx - 140, ky - 70, 34, '#ff9fd8', 'center', '#3b2a7a');
      // grumpy meter
      D.rrect(g, 230, 12, 500, 34, 17, 'rgba(255,255,255,.9)');
      D.bar(g, 280, 20, 440, 18, st.grumpy / st.max, '#ff5d73', '#ffe3ea');
      D.text(g, '😠', 255, 29, 22);
      D.text(g, `⏱ ${Math.max(0, Math.ceil(TIME - t))}`, 940, 30, 24, '#fff', 'right');
      D.text(g, 'TEAM BOSS', 20, 30, 20, '#ffe066', 'left');
      // sea
      g.fillStyle = 'rgba(20,90,170,.85)'; g.fillRect(0, 300, 960, 240);
      for (let i = 0; i < 10; i++) { g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.ellipse((i * 110 + t * 30) % 1000 - 20, 310 + (i % 3) * 14, 40, 5, 0, 0, Math.PI * 2); g.fill(); }
      const xs = D.cols(st.n, 40, 920);
      xs.forEach((x, s) => {
        const p = v.players[s];
        const a = t - st.up[s];
        let h = 0;
        if (a >= 0) h = a < 0.2 ? a / 0.2 : a < UP ? 1 : Math.max(0, 1 - (a - UP) / 0.25);
        // tentacle
        if (h > 0) {
          const tickled = st.tick[s];
          const top = 330 - h * 130;
          g.strokeStyle = tickled ? '#ff9fd8' : '#9b59d0'; g.lineCap = 'round'; g.lineWidth = 30;
          g.beginPath(); g.moveTo(x, 345);
          g.quadraticCurveTo(x + Math.sin(t * 6 + s) * 30, (345 + top) / 2, x + Math.sin(t * 4 + s) * 14, top); g.stroke();
          for (let k = 0; k < 3; k++) { g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(x + 6 + Math.sin(t * 5 + k) * 6, top + 20 + k * 30 * h, 5, 0, Math.PI * 2); g.fill(); }
          if (tickled) { D.emoji(g, '💕', x + 20, top - 20 - (t - st.tickT[s]) * 40, 30); D.emoji(g, '😆', x, top - 4, 28); }
          else D.emoji(g, '👀', x, top - 4, 24);
        }
        if (t - st.splashT[s] < 0.3) D.emoji(g, '💦', x, 340, 34);
        // boat + player
        D.emoji(g, '🛶', x, 450, 80);
        D.avatar(g, p, x, 420, 24, null);
        D.text(g, `${st.tickles[s]} 💕`, x + 62, 452, 18, '#fff', 'left');
        if (v.keys[s]) { D.rrect(g, x - 28, 506, 56, 26, 8, '#fff', p.color, 3); D.text(g, v.keys[s], x, 519, 14); }
      });
    },
  });
})();
