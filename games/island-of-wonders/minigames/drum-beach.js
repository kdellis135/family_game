/* 🥁 BEACH DRUMS — rhythm. Tap when a coconut reaches your drum. Everyone plays the same song! */
(function () {
  const { D } = MG;
  const HIT_X = 200, SPEED = 330, BEAT = 0.5;
  const WIN = [0.06, 0.11, 0.17];          // perfect, great, ok (seconds)
  // the song: beats where a note appears (1 = note). Add or change patterns to make new songs.
  const SONGS = [
    '1010101011011010' + '1010110110101111',
    '1001101010011011' + '1101101010101101',
    '1110101011101010' + '1011011010111101',
  ];

  MiniGames.register({
    id: 'drum-beach', name: 'Beach Drums', icon: '🥁', kind: 'ffa', control: 'tap', maxTime: 26,
    pressSound: 'drum',
    howto: 'Tap your key when a coconut 🥥 hits your drum. Perfect timing = more points!',

    init(ctx) {
      const song = SONGS[Math.random() * SONGS.length | 0];
      const notes = [];
      for (let i = 0; i < song.length; i++) if (song[i] === '1') notes.push(+(2.2 + i * BEAT).toFixed(2));
      const n = ctx.n;
      return {
        n, notes, end: notes[notes.length - 1] + 1.2, over: false,
        hit: Array.from({ length: n }, () => Array(notes.length).fill(-1)),   // -1 coming, 0 miss, 1 ok, 2 great, 3 perfect
        hitT: Array.from({ length: n }, () => Array(notes.length).fill(0)),
        score: Array(n).fill(0), combo: Array(n).fill(0),
      };
    },

    input(st, s, down) {
      if (!down) return;
      let best = -1, bd = 9;
      st.notes.forEach((nt, i) => {
        if (st.hit[s][i] !== -1) return;
        const d = Math.abs(st.t - nt);
        if (d < bd) { bd = d; best = i; }
      });
      if (best < 0 || bd > WIN[2]) return;
      const grade = bd <= WIN[0] ? 3 : bd <= WIN[1] ? 2 : 1;
      st.hit[s][best] = grade;
      st.hitT[s][best] = +st.t.toFixed(2);
      st.combo[s]++;
      st.score[s] += grade + (st.combo[s] >= 5 ? 1 : 0);
    },

    tick(st) {
      for (let s = 0; s < st.n; s++) {
        st.notes.forEach((nt, i) => {
          if (st.hit[s][i] === -1 && st.t > nt + WIN[2]) { st.hit[s][i] = 0; st.combo[s] = 0; }
        });
      }
      if (st.t >= st.end) st.over = true;
    },

    result(st) { return { scores: st.score.slice(), labels: st.score.map(s => `${s} pts`) }; },

    soloGoal: 'Drum up 30 points!',
    soloWin: st => st.score[0] >= 30,

    bot(st, s) {
      return st.notes.some((nt, i) => st.hit[s][i] === -1 && Math.abs(st.t - (nt + (s - 1.5) * 0.02)) < 0.03);
    },

    draw(g, st, v) {
      const t = v.t;
      D.scene(g, 'sunset', t);
      // local backing beat (each computer plays its own so it sounds on time)
      const beat = Math.floor((t - 2.2) / BEAT);
      if (t > 1 && t < st.end && (v.local.beat == null || beat > v.local.beat)) { v.local.beat = beat; if (beat >= -4) MG.play(beat % 2 ? 'tick' : 'beat'); }
      if (t < 2.2) D.pill(g, 'Get ready... 🎵', 480, 26, { size: 20 });
      const lanes = D.lanes(st.n, 50, 535);
      lanes.forEach((L, s) => {
        const p = v.players[s];
        const sc = Math.min(1, L.h / 120);
        D.panel(g, 10, L.top + 6, 940, L.h - 12, { bg: 'rgba(20,14,50,.45)', border: 'rgba(255,255,255,.25)', r: 20 });
        const lg = g.createLinearGradient(HIT_X, 0, 940, 0); lg.addColorStop(0, 'rgba(255,220,160,.25)'); lg.addColorStop(1, 'rgba(255,220,160,0)');
        g.fillStyle = lg; g.fillRect(HIT_X, L.mid - 2, 800, 4);
        // drum + avatar
        D.avatar(g, p, 60, L.mid, 26 * sc, null);
        const lastHit = Math.max(...st.hitT[s]);
        const bump = t - lastHit < 0.12 ? 1.15 : 1;
        if (bump > 1) D.glow(g, HIT_X, L.mid, 60 * sc, '#ffd08a', .8);
        D.emoji(g, '🥁', HIT_X, L.mid, 54 * sc * bump);
        g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 3;
        g.beginPath(); g.arc(HIT_X, L.mid, 34 * sc, 0, Math.PI * 2); g.stroke();
        // notes
        st.notes.forEach((nt, i) => {
          const h = st.hit[s][i];
          const x = HIT_X + (nt - t) * SPEED;
          if (h > 0) {
            const a = t - st.hitT[s][i];
            if (a < 0.5) D.text(g, ['', 'OK', 'Great!', 'Perfect!'][h], HIT_X, L.mid - 30 * sc - a * 60, 18 + h * 2, ['#fff', '#fff', '#ffe066', '#7dffb0'][h], 'center', 'rgba(0,0,0,.35)');
            return;
          }
          if (x < HIT_X - 60 || x > 980) return;
          // a glowing beat gem in the player's colour (faded once it has been missed)
          const r = 16 * sc, near = Math.max(0, 1 - Math.abs(x - HIT_X) / 120);
          g.save(); g.globalAlpha = h === 0 ? .3 : 1;
          if (h !== 0) D.glow(g, x, L.mid, r * (2 + near), p.color, .35 + near * .4);
          const gr = g.createRadialGradient(x - r * .35, L.mid - r * .4, r * .1, x, L.mid, r);
          gr.addColorStop(0, '#ffffff'); gr.addColorStop(.35, p.color); gr.addColorStop(1, 'rgba(20,10,40,.9)');
          g.fillStyle = gr; g.beginPath(); g.arc(x, L.mid, r, 0, Math.PI * 2); g.fill();
          g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2.5; g.stroke();
          g.restore();
          D.text(g, '♪', x, L.mid + 1, 18 * sc, '#ffffff');
        });
        D.text(g, `${st.score[s]}`, 930, L.mid, 26, '#fff', 'right', 'rgba(0,0,0,.25)');
        if (st.combo[s] >= 5) D.text(g, `🔥${st.combo[s]}`, 930, L.mid + 24 * sc, 16, '#ffe066', 'right');
        if (v.keys[s]) D.key(g, v.keys[s], 129, L.mid, p.color);
      });
    },
  });
})();
