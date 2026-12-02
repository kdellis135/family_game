/*
 * NET-SYNC — glue between the game and shared/net.js
 * ===================================================
 * The HOST (or the single computer in local mode) runs ALL game logic in game.js and owns the state `S`.
 * Every other computer is a "screen + buttons": it draws whatever state the host sends, and sends
 * button presses back. Net.send() loops back on the host, so EVERY action takes the same path:
 *
 *    button / key  →  Sync.act()  →  Net.send  →  host: Game.onAct()  →  state changes  →  Sync.state()
 *                                                                                      →  every screen redraws
 * Messages
 *   host → all     { t:'state', s }       the full game state (sent after every change, bundled per tick)
 *                  { t:'fx', e }          one-off effects: sounds, confetti, banners, toasts
 *                  { t:'mg', seq, st }    mini-game state, ~20 times a second while a mini-game runs
 *   any → host     { t:'act', pid, v }    answer to prompt `pid` (a button, a path, a quiz answer...)
 *                  { t:'mgk', pi, d }     mini-game key of player `pi` went down (d=1) or up (d=0)
 *                  { t:'hello', hats }    a computer joined the game and says which token hats its players wear
 */
(function () {
  let started = false;
  let pending = null;          // state waiting to be flushed (host)
  let hostHandlers = null;     // { act, key, hello, peerLeave }

  function flush() {
    const S = pending;
    pending = null;
    if (!S) return;
    UI.render(S);
    if (Net.role === 'host') Net.broadcast({ t: 'state', s: S });
  }

  window.Sync = {
    get isHost() { return Net.role !== 'client'; },

    /** Called once when the game screen starts. handlers = host callbacks (null on clients). */
    start(handlers) {
      hostHandlers = handlers;
      if (started) return;
      started = true;
      Net.on('message', (msg, from) => {
        if (!msg || typeof msg !== 'object') return;
        if (Net.role === 'client') {
          if (msg.t === 'state') UI.render(msg.s);
          else if (msg.t === 'fx') UI.fx(msg.e);
          else if (msg.t === 'mg') MGView.feed(msg.seq, msg.st);
          return;
        }
        if (!hostHandlers) return;
        if (msg.t === 'act') hostHandlers.act(msg, from);
        else if (msg.t === 'mgk') hostHandlers.key(msg, from);
        else if (msg.t === 'hello') hostHandlers.hello(msg, from);
      });
      Net.on('peer-leave', id => { if (hostHandlers) hostHandlers.peerLeave(id); });
      Net.on('disconnected', () => UI.lostHost());
    },

    // ---------------------------------------------------------------- host side
    /** Draw the state here and send it to everyone (bundled: many calls in one tick = one message). */
    state(S) {
      const first = !pending;
      pending = S;
      if (first) Promise.resolve().then(flush);
    },
    /** Play an effect here and on every other computer. */
    fx(e) {
      UI.fx(e);
      if (Net.role === 'host') Net.broadcast({ t: 'fx', e });
    },
    mg(seq, st) { if (Net.role === 'host') Net.broadcast({ t: 'mg', seq, st }); },

    // ---------------------------------------------------------------- any computer
    act(pid, v) { Net.send({ t: 'act', pid, v }); },
    key(pi, d) { Net.send({ t: 'mgk', pi, d: d ? 1 : 0 }); },
    hello(hats) { Net.send({ t: 'hello', hats }); },
  };
})();
