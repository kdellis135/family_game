/* 🐉 DRAGON LULLABY — BOSS (co-op timing). Tap when your moon is inside the star zone to sing a note. Put the dragon to sleep together! */
(function () {
  const { D } = MG;
  const TIME = 28, SPEED = 0.6, ZONE = 0.1, WAKE = 1.0, OOPS = 0.6;

  const pos = (st, s, t) => MG.pp((t + st.ph[s]) * SPEED * 2);

  MiniGames.register({
    id: 'dragon-lullaby', name: 'Dragon Lullaby', icon: '🐉', kind: 'coop', boss: true, control: 'tap', maxTime: TIME + 2,
    howto: 'Tap when your 🌙 moon is inside the ⭐ star zone to sing a note. Sing the dragon to sleep together!',

    init(ctx) {
      const n = ctx.n;
      return {
        n, sleep: 0, unit: 100 / (6 * n), over: false, win: false,
        ph: Array.from({ length: n }, () => Math.random() * 2),
        zone: Array.from({ length: n }, () => 0.25 + Math.random() * 0.5),
        noteT: Array(n).fill(-9), honkT: Array(n).fill(-9), notes: Array(n).fill(0), perfect: Array(n).fill(0),
      };
    },

    input(st, s, down) {
      if (!down || st.over || st.t - st.honkT[s] < OOPS) return;
      const d = Math.abs(pos(st, s, st.t) - st.zone[s]);
      if (d <= ZONE) {
        const perfect = d <= ZONE / 3;
        st.sleep = Math.min(100, st.sleep + st.unit * (perfect ? 1.5 : 1));
        st.noteT[s] = st.t; st.notes[s]++; st.perfect[s] = perfect ? 1 : 0;
        st.zone[s] = 0.15 + Math.random() * 0.7;
        MG.sfx(st, 'note');
        if (st.sleep >= 100) { st.over = true; st.win = true; MG.sfx(st, 'win'); }
      } else {
        st.honkT[s] = st.t;
        MG.sfx(st, 'honk');
      }
    },

    tick(st, dt) {
      if (st.over) return;
      st.sleep = Math.max(0, st.sleep - WAKE * dt);
      if (st.t >= TIME) { st.over = true; st.win = false; }
    },

    result(st) {
      return st.win ? { win: true, text: 'Zzzzz... The dragon is fast asleep! 🐉💤' } : { win: false, text: `The dragon is ${Math.round(st.sleep)}% sleepy. So close!` };
    },

    bot(st, s) {
      return st.t > 1 && Math.abs(pos(st, s, st.t) - st.zone[s]) < ZONE * (0.5 + s * 0.15);
    },

    draw(g, st, v) {
      const t = v.t;
      D.scene(g, 'volcano', t);
      for (let i = 0; i < 16; i++) D.sparkle(g, (i * 131) % 960, (i * 71) % 220, 3, '#ffffff', .3 + .5 * Math.sin(t * 2 + i));
      // dragon
      const sl = st.sleep / 100;
      const dx = 480, dy = 210 + Math.sin(t * (2 - sl * 1.5)) * 6;
      D.glow(g, dx, dy, 150, sl > .6 ? '#7a6cff' : '#ff7a3d', .4);
      D.emoji(g, '🐉', dx, dy, 170, sl * 0.35);
      D.emoji(g, sl > .8 ? '😴' : sl > .5 ? '😪' : sl > .2 ? '😑' : '😤', dx + 100, dy - 70, 50);
      for (let k = 0; k < Math.floor(sl * 4); k++) D.text(g, 'z', dx + 120 + k * 22 + Math.sin(t * 2 + k) * 4, dy - 100 - k * 22, 18 + k * 6, '#cfe6ff');
      // sleep meter
      D.panel(g, 230, 8, 500, 38);
      D.bar(g, 280, 17, 436, 20, sl, '#9a6bff');
      D.text(g, '💤', 255, 27, 22);
      D.timer(g, TIME - t, 890, 28);
      D.pill(g, 'TEAM BOSS', 86, 28, { size: 16, color: '#ffe27a' });
      D.panel(g, 20, 342, 920, 196, { bg: 'rgba(10,8,30,.55)', r: 22 });
      // bars
      const lanes = D.lanes(st.n, 350, 535);
      lanes.forEach((L, s) => {
        const p = v.players[s];
        const x0 = 150, w = 700, y = L.mid, h = Math.min(30, L.h * .5);
        D.avatar(g, p, 70, y, Math.min(22, L.h * .4), null);
        D.rrect(g, x0, y - h / 2, w, h, h / 2, 'rgba(255,255,255,.2)', 'rgba(255,255,255,.4)', 2);
        const z = st.zone[s];
        D.rrect(g, x0 + (z - ZONE) * w, y - h / 2, ZONE * 2 * w, h, h / 2, 'rgba(255,224,102,.8)');
        D.emoji(g, '⭐', x0 + z * w, y, h * .8);
        const honk = t - st.honkT[s] < OOPS;
        D.emoji(g, '🌙', x0 + pos(st, s, t) * w, y, h * 1.3, 0, honk ? .4 : 1);
        if (honk) D.text(g, 'honk!', x0 + pos(st, s, t) * w, y - h, 16, '#ffb0b0');
        const na = t - st.noteT[s];
        if (na < 1.2) D.emoji(g, '🎵', x0 + z * w + (dx - x0 - z * w) * na / 1.2, y - na / 1.2 * (y - dy), 28);
        if (na < 0.6) D.text(g, st.perfect[s] ? 'Perfect!' : 'Nice!', x0 + w + 40, y, 16, '#7dffb0');
        if (v.keys[s]) D.key(g, v.keys[s], 124, y, p.color);
      });
    },
  });
})();
