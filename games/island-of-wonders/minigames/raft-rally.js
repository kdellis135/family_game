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

    draw(g, st, v) {
      const t = v.t;
      const frac = st.prog / st.goal;
      const storm = Math.min(1, t / TIME);
      D.bg(g, st.boss ? '#5b6888' : '#7fd3ff', st.boss ? '#9aa6c6' : '#d8f3ff');
      // storm cloud chasing from the left
      const sx = -40 + storm * 260;
      D.emoji(g, '⛈️', sx, 110, 150 + storm * 40);
      for (let i = 0; i < 12; i++) { g.strokeStyle = 'rgba(80,120,200,.5)'; g.lineWidth = 2; const rx = sx - 60 + (i * 17) % 130, ry = 170 + ((t * 300 + i * 40) % 160); g.beginPath(); g.moveTo(rx, ry); g.lineTo(rx - 6, ry + 14); g.stroke(); }
      // island on the right gets closer
      const ix = 1080 - frac * 260;
      D.emoji(g, '🏝️', ix, 300, 210);
      // sea
      g.fillStyle = '#2b9df0'; g.fillRect(0, 330, 960, 210);
      const speed = 60 + frac * 20 + (t - Math.max(...st.last) < 0.3 ? 160 : 0);
      v.local.wx = (v.local.wx || 0) + speed * (1 / 60);
      for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) {
        const x = ((i * 130 - v.local.wx * (1 + r * .3)) % 1170 + 1170) % 1170 - 100;
        g.fillStyle = 'rgba(255,255,255,.35)';
        g.beginPath(); g.ellipse(x, 360 + r * 48, 34, 6, 0, 0, Math.PI * 2); g.fill();
      }
      // raft
      const rx = 300 + frac * 120, ry = 380 + Math.sin(t * 3) * 5;
      D.rrect(g, rx - 170, ry, 340, 34, 12, '#a0703c', '#7a5229', 4);
      for (let k = 0; k < 6; k++) { g.fillStyle = '#8b5a2b'; g.fillRect(rx - 165 + k * 56, ry + 4, 4, 26); }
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
        if (v.keys[s]) { D.rrect(g, x - 26, ry + 44, 52, 24, 8, '#fff', p.color, 3); D.text(g, v.keys[s], x, ry + 56, 13); }
      });
      if (t - st.syncT < 0.5) D.text(g, 'SYNC! ×1.5', rx, ry - 90 - (t - st.syncT) * 40, 30, '#ffe066', 'center', '#23304a');
      // progress bar
      D.rrect(g, 160, 16, 640, 40, 20, 'rgba(255,255,255,.85)');
      D.bar(g, 170, 24, 620, 24, frac, '#2ecc71', '#e3e8f2');
      D.emoji(g, '🛶', 170 + 620 * frac, 36, 30);
      D.emoji(g, '🏝️', 820, 36, 30);
      D.text(g, `⏱ ${Math.max(0, Math.ceil(TIME - t))}`, 940, 36, 24, '#fff', 'right', 'rgba(0,0,0,.3)');
      D.text(g, 'TEAM GAME', 20, 36, 20, '#fff', 'left', 'rgba(0,0,0,.3)');
    },
  });
})();
