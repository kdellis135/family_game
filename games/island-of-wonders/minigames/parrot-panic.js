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
