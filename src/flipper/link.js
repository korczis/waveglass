// A Flipper Zero on this computer's USB, held over its serial port (Web Serial: { readable, writable },
// already open). Its port begins as a command line; `start_rpc_session` turns it into the messages of
// src/flipper/wire.js. A request is asked one at a time, and answered or given up on; the screen comes by itself.
//
//   link = await WaveglassFlipperLink(port, { onFrame, onGone })
//     link.info(), link.power()       { key: value }
//     link.press('ok', long, still)   a button of the device, down and up as one: nothing else is asked between them. `still()` is asked
//                                     when the device is free for it; false, and it is not made and press() gives false.
//                                     An error with `held`: the button may still be down
//     link.list(path), link.read(path)
//     link.listen(hz, onText)         its receiver, as the command line prints it; nothing else is asked meanwhile
//     link.session()                  back from listening to requests
//     link.ask(kind, body)            the bodies of the answer
//     link.close()                    the stream and the session end, and the port is free again
(function (g) {
  'use strict';
  const W = g.WaveglassFlipperWire;
  const KEYS = { up: 0, down: 1, right: 2, left: 3, ok: 4, back: 5 };
  const DOWN = 0; const UP = 1; const SHORT = 2; const LONG = 3;
  const say = (text) => text; // said in English here; the page shows it in its reader's language (heard)
  // An unsolicited screen update can arrive between any two parts of an RPC reply.
  function route(kind, id, pending) {
    if (kind === W.KIND.frame) return 'frame';
    return pending !== 0 && id === pending ? 'reply' : 'ignore';
  }
  // the firmware's refusals (PB.CommandStatus), those a reader can act on
  const REFUSED = { 4: say('the Flipper is busy with something else'), 7: say('the file is not on the card'), 5: say('the Flipper has no card'),
    16: say('the app did not start'), 17: say('an app is open on the Flipper: leave it first'), 21: say('the app does not answer'), 22: say('the app refused it') };

  g.WaveglassFlipperLink = async function open(port, { onFrame = () => {}, onGone = () => {}, wait = 5000 } = {}) {
    const reader = port.readable.getReader();
    const writer = port.writable.getWriter();
    const frames = W.framer();
    let talk = null; // the command line's text so far, until the session starts
    let hear = null; // who waits for bytes of the command line
    let interrupted = null; // stop waiting for the prompt as soon as the port goes away
    let asked = null; // the request under way: { id, bodies, done, fail }
    let last = Promise.resolve();
    let id = 0;
    const key = (which, type) => [...W.number(1, KEYS[which]), ...W.number(2, type)];
    let closing = false;

    function take(bytes) {
      if (talk !== null) { talk += String.fromCharCode(...bytes); if (hear) hear(); return; }
      for (const m of frames(bytes)) {
        const to = route(m.kind, m.id, asked ? asked.id : 0);
        if (to === 'frame') { // a picture that cannot be shown ends no session: a button may be down
          try { onFrame(W.value(m.body, 1, new Uint8Array(0)), W.value(m.body, 2, 0)); } catch (e) { console.error(e); }
        }
        else if (to === 'reply') {
          if (m.status) asked.fail(Object.assign(new Error(REFUSED[m.status] || say('the Flipper refused it')), { status: m.status }));
          else { asked.bodies.push(m.body); if (!m.more) asked.done(asked.bodies); }
        }
      }
    }
    let down = null; // the button that is down, until the device says that it is up
    const unplugged = new Error(say('the Flipper was unplugged'));
    let ended = null;
    const pump = (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          take(value);
        }
      } catch (e) { if (e.name !== 'NetworkError') ended = e; } // that one is the browser's word for a cable pulled out
      ended = ended || unplugged;
      if (asked) asked.fail(ended);
      if (interrupted) interrupted(ended);
      if (closing) return;
      // what it says cannot be read any more, but it still hears: nothing holds its button down after this
      if (down !== null && ended !== unplugged) { id += 1; await within(writer.write(W.main(id, W.KIND.key, key(down, UP))), '').catch(() => {}); }
      reader.releaseLock(); // a port still held refuses to close, and then to open again
      writer.releaseLock();
      onGone(ended);
    })();
    const within = (promise, what) => {
      let timer;
      const late = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error(what)), wait); });
      return Promise.race([promise, late]).finally(() => clearTimeout(timer));
    };
    /** Sends a line to the command line and waits for one of `tokens` in what it says. */
    async function line(send, ...tokens) {
      if (ended) throw ended;
      talk = '';
      const heard = new Promise((done, fail) => {
        interrupted = fail;
        hear = () => { if (tokens.some((x) => talk.includes(x))) done(); };
      });
      try {
        const wrote = writer.write(new TextEncoder().encode(send));
        await within(Promise.all([wrote, heard]),
          say('the Flipper does not answer: close qFlipper, or plug it in again'));
      } finally {
        hear = null;
        interrupted = null;
      }
    }
    /** Whether it can be asked anything now. */
    function able() {
      if (ended) throw ended;
      if (talk !== null) throw new Error(say('the Flipper is listening: stop that first')); // the command line would take it as typing
    }
    /** One request; only for `work` whose turn it is. */
    async function request(kind, body) {
      able();
      id += 1;
      const answer = new Promise((done, fail) => { asked = { id, bodies: [], done, fail }; });
      try {
        const [, bodies] = await within(Promise.all([writer.write(W.main(id, kind, body)), answer]), say('the Flipper does not answer'));
        return bodies;
      } finally { asked = null; }
    }
    /** The device has one line for all that is asked of it. `work` is done when its turn comes, and whole: what comes
     *  after it waits, so a button that went down is up again before anything else is asked. */
    function alone(work) {
      const turn = last.then(work);
      last = turn.catch(() => {});
      return turn;
    }
    const ask = (kind, body) => alone(() => request(kind, body));
    async function free() {
      closing = true;
      await reader.cancel().catch(() => {});
      await pump;
      reader.releaseLock();
      writer.releaseLock();
    }
    const pairs = async (kind) => Object.fromEntries((await ask(kind)).map((b) => [W.text(b, 1), W.text(b, 2)]));

    async function session() {
      await line('\x03\r', '>: '); // Ctrl-C ends a command somebody left running
      const echo = 'start_rpc_session\r\n';
      await line('start_rpc_session\r', echo);
      const rest = talk.slice(talk.indexOf(echo) + echo.length);
      talk = null;
      take(Uint8Array.from(rest, (c) => c.charCodeAt(0)));
      await request(W.KIND.ping);
    }
    async function leave() {
      await request(W.KIND.streamOff);
      await request(W.KIND.stop);
      await line('\r\r', '>: '); // the first may be swallowed
    }
    try { await session(); } catch (e) { await free(); throw e; }

    return {
      ask,
      info: () => pairs(W.KIND.info),
      power: () => pairs(W.KIND.power),
      watch: () => ask(W.KIND.stream),
      /** The button is let go also when the rest failed, and that is tried twice: one that stays down may transmit. */
      press: (which, long = false, still = () => true) => alone(async () => {
        if (!still()) return false;
        able(); // else nothing is sent, and nothing is down
        const send = (type) => request(W.KIND.key, key(which, type));
        let broke = null;
        down = which;
        try { await send(DOWN); } catch (e) { if (e.status) { down = null; throw e; } broke = e; } // refused, it is not down; not answered, it may be
        try { if (!broke) await send(long ? LONG : SHORT); } catch (e) { broke = e; }
        try { await send(UP).catch(() => send(UP)); } catch (_) {
          throw ended === unplugged ? ended : Object.assign(new Error(say('the Flipper did not say that it let the button go: press the same button on the Flipper itself')), { held: true });
        } finally { down = null; }
        if (broke) throw broke;
        return true;
      }),
      async list(path) {
        const files = (await ask(W.KIND.list, W.block(1, path))).flatMap((b) => b.map(([, f]) => W.fields(f)));
        return files.map((f) => ({ name: W.text(f, 2), folder: W.value(f, 1, 0) === 1, size: W.value(f, 3, 0) }))
          .sort((a, b) => b.folder - a.folder || a.name.localeCompare(b.name));
      },
      async read(path) {
        const parts = (await ask(W.KIND.read, W.block(1, path))).map((b) => W.value(W.fields(W.value(b, 1, new Uint8Array(0))), 4, new Uint8Array(0)));
        const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
        let at = 0;
        for (const p of parts) { out.set(p, at); at += p.length; }
        return out;
      },
      /** The receiver of the command line: it decodes and sends nothing. A frequency the radio cannot
       *  take is refused, and the session is back. */
      listen: (hz, onText) => alone(async () => {
        await leave();
        const start = 'to stop\r\n';
        await line(`subghz rx ${hz} 0\r`, start, 'must be in');
        if (!talk.includes(start)) { await session(); throw new Error(say('the Flipper cannot listen on this frequency')); }
        talk = talk.slice(talk.indexOf(start) + start.length); // a packet may have come with it
        hear = () => { const text = talk; talk = ''; if (text) onText(text); };
        hear();
      }),
      session: () => alone(session),
      /** Back to the command line before the port is let go: one left inside a session can stay deaf. */
      close: () => alone(async () => {
        try {
          if (talk === null) await leave(); else await line('\x03', '>: ');
        } catch (_) { /* unplugged, or silent: there is nothing left to end */ }
        await free();
      }),
    };
  };
  g.WaveglassFlipperLink.route = route;
})(globalThis);
