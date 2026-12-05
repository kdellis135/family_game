/*
 * FAMILY GAME NIGHT · UI KIT (JavaScript half). Pair with shared/ui-kit.css and <body class="uk">.
 * Uses GSAP (shared/vendor/gsap/gsap.min.js) for motion when it is loaded; everything still works without it.
 *
 *   UIKit.show(el, {from:'up'|'down'|'scale', delay})   fade/slide a screen or panel in (removes [hidden])
 *   UIKit.hide(el)                                       fade out, then sets [hidden]
 *   UIKit.swap(fromEl, toEl)                             screen transition
 *   UIKit.stagger(elements, {y, delay, each})            cascade a list in
 *   UIKit.openModal(el) / UIKit.closeModal(el)           .uk-modal overlays with a springy panel
 *   UIKit.toast(text, {icon, ms})                        small message at the top
 *   UIKit.countUp(el, to, {from, duration, format})      animated number counter (format: n => string)
 *   UIKit.countdownStep(text, {go, color})               one big "3" / "GO!" burst (drive it from your own timer)
 *   UIKit.countdown(3, onGo)                             self-timed 3-2-1-GO!
 *   UIKit.bigMessage(text, {color, ms})                  big centred message ("FINAL LAP!")
 *   UIKit.podium(el, [{place, name, avatar, color, sub}]) animated 1-2-3 podium, returns the GSAP timeline
 *   UIKit.icon(name)                                     inline SVG icon: flag clock pause play gear home turbo
 *                                                        bubble star banana coin trophy refresh users globe link
 *   UIKit.seg(el, values, current, onPick, label)        fills a .uk-seg segmented control
 */
(function () {
  const G = () => window.gsap;
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function show(el, o = {}) {
    if (!el) return;
    el.hidden = false;
    const g = G(); if (!g || reduce()) return;
    const from = o.from || 'up';
    const vars = { opacity: 0, duration: .55, ease: 'power3.out', delay: o.delay || 0, clearProps: 'opacity,transform' };
    if (from === 'up') vars.y = 28; else if (from === 'down') vars.y = -28; else if (from === 'scale') { vars.scale = .92; vars.ease = 'back.out(1.6)'; }
    g.killTweensOf(el); g.from(el, vars);
  }
  function hide(el, o = {}) {
    if (!el || el.hidden) return Promise.resolve();
    const g = G();
    if (!g || reduce()) { el.hidden = true; return Promise.resolve(); }
    return new Promise(res => g.to(el, { opacity: 0, y: o.y ?? -12, duration: .25, ease: 'power2.in', onComplete: () => { el.hidden = true; g.set(el, { clearProps: 'opacity,transform' }); res(); } }));
  }
  async function swap(a, b) { await hide(a); show(b); }
  function stagger(els, o = {}) {
    const g = G(); if (!g || reduce() || !els || !els.length) return;
    g.from(els, { opacity: 0, y: o.y ?? 18, scale: o.scale ?? 1, duration: o.duration || .5, ease: o.ease || 'back.out(1.4)', stagger: o.each ?? .06, delay: o.delay || 0, clearProps: 'opacity,transform' });
  }
  function openModal(el) {
    el.hidden = false;
    const g = G(); if (!g || reduce()) return;
    const panel = el.querySelector('.uk-panel') || el.firstElementChild;
    g.fromTo(el, { opacity: 0 }, { opacity: 1, duration: .2 });
    if (panel) g.fromTo(panel, { scale: .86, y: 20, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: .45, ease: 'back.out(1.7)', clearProps: 'transform,opacity' });
  }
  function closeModal(el) { return hide(el, { y: 0 }); }

  let toastWrap = null;
  function toast(text, o = {}) {
    if (!toastWrap) { toastWrap = document.createElement('div'); toastWrap.className = 'uk-toasts'; document.body.appendChild(toastWrap); }
    const t = document.createElement('div'); t.className = 'uk-toast';
    t.innerHTML = (o.icon ? `<span class="ic">${o.icon}</span>` : '') + '<span></span>';
    t.lastChild.textContent = text;
    toastWrap.appendChild(t);
    const g = G(), ms = o.ms || 2800;
    if (g) {
      g.from(t, { y: -16, opacity: 0, scale: .9, duration: .35, ease: 'back.out(2)' });
      g.to(t, { y: -10, opacity: 0, duration: .35, delay: ms / 1000, onComplete: () => t.remove() });
    } else setTimeout(() => t.remove(), ms);
  }

  function countUp(el, to, o = {}) {
    const fmt = o.format || (n => String(Math.round(n)));
    const g = G();
    if (!g || reduce()) { el.textContent = fmt(to); return; }
    const st = { v: o.from || 0 };
    el.textContent = fmt(st.v);
    g.to(st, { v: to, duration: o.duration || 1.1, delay: o.delay || 0, ease: 'power2.out', onUpdate: () => { el.textContent = fmt(st.v); } });
  }

  // ------------------------------------------------------------ big centred bursts
  let layer = null;
  function countLayer() {
    if (!layer || !layer.isConnected) { layer = document.createElement('div'); layer.className = 'uk-count'; document.body.appendChild(layer); }
    return layer;
  }
  function countdownStep(text, o = {}) {
    const L = countLayer(), g = G();
    L.querySelectorAll('.num,.ring').forEach(n => { if (g) g.killTweensOf(n); n.remove(); });
    const ring = document.createElement('div'); ring.className = 'ring';
    const num = document.createElement('div'); num.className = 'num' + (o.go ? ' go' : ''); num.textContent = text;
    if (o.color) { num.style.setProperty('--c', o.color); ring.style.setProperty('--c', o.color); }
    L.append(ring, num);
    if (!g || reduce()) { setTimeout(() => { num.remove(); ring.remove(); }, 800); return; }
    const tl = g.timeline({ onComplete: () => { num.remove(); ring.remove(); } });
    tl.fromTo(num, { scale: 2.4, opacity: 0, filter: 'blur(12px)' }, { scale: 1, opacity: 1, filter: 'blur(0px)', duration: .38, ease: 'back.out(2.2)' })
      .fromTo(ring, { scale: .4, opacity: .9 }, { scale: 1.6, opacity: 0, duration: .6, ease: 'power2.out' }, '<.05')
      .to(num, { scale: o.go ? 1.25 : .7, opacity: 0, duration: o.go ? .5 : .3, ease: 'power2.in' }, o.go ? '+=.45' : '+=.25');
  }
  function countdown(n = 3, onGo) {
    let k = n;
    const tick = () => {
      if (k > 0) { countdownStep(String(k), { color: ['#3fb6ff', '#9a6bff', '#ff5a6e'][k % 3] }); k--; setTimeout(tick, 1000); }
      else { countdownStep('GO!', { go: true }); onGo && onGo(); }
    };
    tick();
  }
  function bigMessage(text, o = {}) {
    const L = countLayer(), g = G();
    const m = document.createElement('div'); m.className = 'msg'; m.textContent = text;
    if (o.color) m.style.setProperty('--c', o.color);
    m.style.position = 'absolute'; m.style.top = o.top || '30%';
    L.appendChild(m);
    const ms = o.ms || 1400;
    if (!g || reduce()) { setTimeout(() => m.remove(), ms); return; }
    g.timeline({ onComplete: () => m.remove() })
      .fromTo(m, { scale: .4, opacity: 0, rotate: -4 }, { scale: 1, opacity: 1, rotate: 0, duration: .45, ease: 'back.out(2)' })
      .to(m, { y: -30, opacity: 0, duration: .35, ease: 'power2.in' }, `+=${ms / 1000 - .5}`);
  }

  // ------------------------------------------------------------ podium
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function podium(el, entries) {
    const by = p => entries.find(e => e.place === p);
    const order = [2, 1, 3].filter(p => by(p));
    el.classList.add('uk-podium');
    el.innerHTML = order.map(p => {
      const e = by(p);
      return `<div class="pd" data-place="${p}">
        <div class="pd-who"><span class="uk-badge" style="--c:${e.color}">${e.avatar}</span>
          <span class="pd-name">${esc(e.name)}</span>${e.sub ? `<span class="pd-sub">${esc(e.sub)}</span>` : ''}</div>
        <div class="pd-block"><b>${p}</b></div></div>`;
    }).join('');
    const g = G(); if (!g || reduce()) return null;
    const tl = g.timeline();
    [3, 2, 1].forEach((p, i) => {
      const col = el.querySelector(`.pd[data-place="${p}"]`); if (!col) return;
      tl.from(col.querySelector('.pd-block'), { scaleY: 0, duration: .55, ease: 'back.out(1.3)' }, i * .35)
        .from(col.querySelector('.pd-who'), { y: -60, opacity: 0, duration: .6, ease: 'bounce.out' }, i * .35 + .3);
    });
    return tl;
  }

  // ------------------------------------------------------------ segmented control helper
  function seg(el, values, current, onPick, label = v => String(v)) {
    el.classList.add('uk-seg');
    el.innerHTML = '';
    values.forEach(v => {
      const b = document.createElement('button'); b.type = 'button';
      b.setAttribute('aria-pressed', String(v === current)); b.innerHTML = label(v);
      b.onclick = () => { el.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); onPick(v); };
      el.appendChild(b);
    });
  }

  // ------------------------------------------------------------ icons (simple, bold, 24×24)
  const P = {
    flag: '<path d="M5 21V4"/><path d="M5 4h13l-2.5 4L18 12H5"/>',
    clock: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2"/><path d="M9.5 2.5h5"/>',
    pause: '<rect x="6" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.2" fill="currentColor"/>',
    play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M21.5 12h-3M5.5 12h-3M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1M18.7 18.7l-2.1-2.1M7.4 7.4L5.3 5.3"/>',
    home: '<path d="M3.5 11L12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/>',
    turbo: '<path d="M13 2L5 13.5h6L10 22l9-12h-6.5z" fill="currentColor" stroke-linejoin="round"/>',
    bubble: '<circle cx="12" cy="12" r="9"/><path d="M8 8.5a5 5 0 0 1 4-2" />',
    star: '<path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" fill="currentColor" stroke-linejoin="round"/>',
    banana: '<path d="M5 6c-1 6 2.5 12.5 10 13.5 2.5.3 4.5-.5 5-1.5-6 0-11-5-12.5-12z" fill="currentColor" stroke-linejoin="round"/><path d="M5 6l-.5-2.5"/>',
    coin: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M14.5 9.5h-3.5a1.75 1.75 0 0 0 0 3.5h2a1.75 1.75 0 0 1 0 3.5H9.5"/>',
    trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8M9 18h6"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 6"/><path d="M20 4v7h-7"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.6"/><path d="M16 14a5 5 0 0 1 5.5 5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
    car: '<path d="M4 15l1.8-5.2A2 2 0 0 1 7.7 8.5h8.6a2 2 0 0 1 1.9 1.3L20 15v3H4z"/><circle cx="7.5" cy="18" r="1.8" fill="currentColor"/><circle cx="16.5" cy="18" r="1.8" fill="currentColor"/>',
    map: '<path d="M9 4L3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>',
    robot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4"/><circle cx="12" cy="3.5" r="1"/><circle cx="9.5" cy="13" r="1.2" fill="currentColor"/><circle cx="14.5" cy="13" r="1.2" fill="currentColor"/>',
    laps: '<path d="M4 12a8 8 0 0 1 14-5.3"/><path d="M18 3v4h-4"/><path d="M20 12a8 8 0 0 1-14 5.3"/><path d="M6 21v-4h4"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h1M10 10h1M14 10h1M18 10h0M7 14h10"/>',
    sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" fill="currentColor" stroke-linejoin="round"/>',
  };
  function icon(name, cls = '') {
    return `<svg class="uk-ic ${cls}" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">${P[name] || ''}</svg>`;
  }

  window.UIKit = { show, hide, swap, stagger, openModal, closeModal, toast, countUp, countdownStep, countdown, bigMessage, podium, seg, icon };
})();
