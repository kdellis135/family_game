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
