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
