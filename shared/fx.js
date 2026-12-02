/*
 * Shared effects: synthesized sounds (no audio files needed), confetti, toasts, mute button.
 *
 *   FX.play('coin')            sounds: click step dice coin pay buy card win bad pop whoosh
 *   FX.confetti(3000)          celebrate for 3 seconds
 *   FX.toast('Hello!')         small message at the top of the screen
 *   FX.mountMuteButton()       adds a 🔊 / 🔇 toggle in the corner
 *   FX.tone(freq, dur, type, vol, delay, slideTo)   build your own sounds
 */
(function () {
  let ctx = null;
  let muted = localStorage.getItem('familyGame.muted') === '1';

  function ac() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur = 0.12, type = 'sine', vol = 0.15, delay = 0, slideTo = null) {
    const c = ac();
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function noise(dur = 0.2, vol = 0.1, delay = 0) {
    const c = ac();
    const buf = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = c.createBufferSource();
    const g = c.createGain();
    g.gain.value = vol;
    s.buffer = buf;
    s.connect(g).connect(c.destination);
    s.start(c.currentTime + delay);
  }

  const SOUNDS = {
    click: () => tone(660, .05, 'triangle', .1),
    pop:   () => tone(600, .08, 'sine', .15, 0, 1400),
    step:  () => tone(480 + Math.random() * 120, .07, 'triangle', .09),
    dice:  () => { for (let i = 0; i < 7; i++) tone(180 + Math.random() * 500, .035, 'square', .035, i * .06); },
    coin:  () => { tone(988, .08, 'square', .05); tone(1319, .3, 'square', .05, .08); },
    pay:   () => { tone(520, .18, 'triangle', .1, 0, 260); },
    buy:   () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .18, 'triangle', .1, i * .08)),
    card:  () => { tone(500, .15, 'sine', .1, 0, 1200); tone(1200, .2, 'sine', .06, .12); },
    bad:   () => { tone(330, .25, 'triangle', .1, 0, 180); },
    whoosh:() => noise(.35, .08),
    win:   () => {
      [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, .25, 'triangle', .1, i * .12));
      [1319, 1568].forEach((f, i) => tone(f, .5, 'sine', .06, .75 + i * .15));
    },
  };

  function play(name) {
    if (muted) return;
    try { SOUNDS[name] && SOUNDS[name](); } catch (e) { /* audio not available */ }
  }

  function isMuted() { return muted; }
  function setMuted(m) { muted = m; localStorage.setItem('familyGame.muted', m ? '1' : '0'); }

  function mountMuteButton() {
    const b = document.createElement('button');
    b.className = 'fx-mute';
    b.title = 'Sound on/off (M)';
    const upd = () => b.textContent = muted ? '🔇' : '🔊';
    b.onclick = () => { setMuted(!muted); upd(); b.blur(); };
    document.addEventListener('keydown', e => {
      if ((e.key === 'm' || e.key === 'M') && !/input|textarea/i.test(e.target.tagName)) b.onclick();
    });
    upd();
    document.body.appendChild(b);
  }

  let toastWrap = null;
  function toast(msg) {
    if (!toastWrap) {
      toastWrap = document.createElement('div');
      toastWrap.className = 'fx-toast-wrap';
      document.body.appendChild(toastWrap);
    }
    const t = document.createElement('div');
    t.className = 'fx-toast';
    t.textContent = msg;
    toastWrap.appendChild(t);
    setTimeout(() => t.remove(), 3000);
  }

  function confetti(duration = 2500) {
    const cv = document.createElement('canvas');
    cv.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9998';
    cv.width = innerWidth; cv.height = innerHeight;
    document.body.appendChild(cv);
    const g = cv.getContext('2d');
    const colors = ['#ff5d73', '#3fa7ff', '#2ecc71', '#ffb020', '#a66bff', '#ff7ad9', '#15c3c3'];
    const parts = Array.from({ length: 220 }, () => ({
      x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * .5,
      vx: (Math.random() - .5) * 4, vy: 2 + Math.random() * 4,
      r: 4 + Math.random() * 6, a: Math.random() * 6, va: (Math.random() - .5) * .3,
      c: colors[(Math.random() * colors.length) | 0],
    }));
    const start = performance.now();
    (function frame(now) {
      g.clearRect(0, 0, cv.width, cv.height);
      const fade = Math.max(0, 1 - Math.max(0, now - start - duration) / 800);
      parts.forEach(p => {
        p.x += p.vx; p.y += p.vy; p.vy += .04; p.a += p.va;
        if (p.y > cv.height + 20 && now - start < duration) { p.y = -20; p.vy = 2 + Math.random() * 3; }
        g.save(); g.globalAlpha = fade; g.translate(p.x, p.y); g.rotate(p.a);
        g.fillStyle = p.c; g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); g.restore();
      });
      if (fade > 0) requestAnimationFrame(frame); else cv.remove();
    })(start);
  }

  window.FX = { play, tone, noise, toast, confetti, isMuted, setMuted, mountMuteButton };
})();
