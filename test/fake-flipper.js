// A Flipper Zero for the tests: a model of its USB serial port, as the firmware answers (Momentum mntm-011's
// services/rpc and the Sub-GHz app's RPC scene). It begins as a command line, becomes a session with
// start_rpc_session, streams a frame at a change of its screen and holds one app at a time. In a page it
// takes the place of navigator.serial; sessionStorage 'fake-serial' = 'absent' gives the browser none.
//
// Knobs: device.set({ cancel, silent, late: <loads the app misses while it starts>, refuse: { <kind>: <status> },
// drop: <the kind of request it is unplugged at> }), unplug(), end(), garbage(on), jam(); device.log lists what it did.
((g) => {
  const W = () => g.WaveglassFlipperWire;
  const CARD = {
    '/ext/subghz': [['remote', 1], ['gate.sub', 0], ['roll.sub', 0], ['notes.txt', 0]],
    '/ext/subghz/remote': [['bad.sub', 0]],
  };
  const sub = (protocol) => `Filetype: Flipper SubGhz Key File\r\nVersion: 1\r\nFrequency: 433920000\r\nPreset: FuriHalSubGhzPresetOok650Async\r\nProtocol: ${protocol}\r\nBit: 24\r\n${'Key: 00 00 00 00 00 5A 5A 5A\r\n'.repeat(30)}`;
  const FILES = { '/ext/subghz/gate.sub': sub('Princeton'), '/ext/subghz/roll.sub': sub('KeeLoq'), '/ext/subghz/remote/bad.sub': 'nothing of the kind' };
  function make() {
    const log = [];
    let knobs = { cancel: false, silent: false, late: 0, refuse: {} };
    let out = null;
    let frames = null; // the session's messages, while there is one
    let watching = false;
    let app = null;
    let shift = 0;
    let garbled = false;
    let port = null;
    const say = (bytes) => { if (out && !knobs.silent) out.enqueue(typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes); };
    function answer(id, kind = 4, body = [], { status = 0, more = false } = {}) {
      const w = W();
      const m = [...w.number(1, id), ...w.number(2, status), ...w.number(3, more ? 1 : 0), ...w.block(kind, body)];
      const bytes = Uint8Array.from([...w.varint(m.length), ...m]);
      say(bytes.slice(0, 1)); // a message comes in pieces
      say(bytes.slice(1));
    }
    const screen = () => { const f = new Uint8Array(1024); f.fill(255, shift * 8, shift * 8 + 8); return f; };
    const show = () => { if (watching) answer(0, W().KIND.frame, [...W().block(1, screen()), ...W().number(2, 0)]); };
    function serve({ id, kind, body }) {
      const w = W();
      const K = w.KIND;
      if (knobs.drop === kind) { device.unplug(); return; }
      const refused = knobs.refuse[kind];
      if (refused) { answer(id, 4, [], { status: refused }); return; }
      const many = (is, all) => all.forEach((b, i) => answer(id, is, b, { more: i < all.length - 1 }));
      const pairs = (is, o) => many(is, Object.entries(o).map(([k, v]) => [...w.block(1, k), ...w.block(2, v)]));
      const needsApp = (fn) => { if (!app) answer(id, 4, [], { status: 21 }); else fn(); };
      switch (kind) {
        case K.info: pairs(K.infoIs, { hardware_name: 'Testing', firmware_version: 'fake-1' }); break;
        case K.power: pairs(K.powerIs, { charge_level: '87' }); break;
        case K.list: { const l = CARD[w.text(body, 1)] || [];
          many(K.listIs, l.map(([name, dir]) => w.block(1, [...w.number(1, dir), ...w.block(2, name), ...w.number(3, dir ? 0 : 1200)]))); break; }
        case K.read: { const t = new TextEncoder().encode(FILES[w.text(body, 1)]);
          const parts = []; for (let i = 0; i < t.length; i += 512) parts.push(w.block(1, w.block(4, t.slice(i, i + 512))));
          many(K.readIs, parts); break; }
        case K.stream: watching = true; answer(id); show(); break;
        case K.streamOff: watching = false; answer(id); break;
        case K.key: { const type = w.value(body, 2, 0); log.push(`key ${w.value(body, 1, 0)} ${type}`); if (type === 2) { shift += 1; } answer(id); show(); break; }
        case K.start: app = { name: `${w.text(body, 1)} ${w.text(body, 2)}`, late: knobs.late }; log.push(`start ${app.name}`); answer(id); break;
        case K.load: needsApp(() => { if (app.late > 0) { app.late -= 1; answer(id, 4, [], { status: 21 }); return; } log.push(`load ${w.text(body, 1)}`); answer(id); }); break;
        case K.press: needsApp(() => { app.air = true; log.push('on the air'); answer(id); }); break;
        case K.release: needsApp(() => { if (app.air) log.push('off the air'); app.air = false; answer(id); }); break;
        case K.exit: needsApp(() => { app = null; log.push('exit'); answer(id); }); break;
        case K.stop: answer(id); frames = null; watching = false; if (app && app.air) log.push('off the air'); app = null; break;
        default: answer(id);
      }
    }
    function hear(bytes) {
      if (frames) { for (const m of frames(bytes)) serve(m); return; }
      const text = new TextDecoder().decode(bytes);
      if (text === 'start_rpc_session\r') { frames = W().framer(); say('start_rpc_session\r\n'); if (garbled) say(Uint8Array.from([255, 255, 255, 1])); return; }
      say(`${text.includes('\x03') ? 'Welcome to a Flipper that is a model\r\n' : ''}\r\n>: `);
    }
    port = {
      readable: null, writable: null,
      async open(o) {
        log.push(`open ${o.baudRate}`);
        port.readable = new ReadableStream({ start(c) { out = c; }, cancel() { out = null; } });
        port.writable = new WritableStream({ write: (b) => { hear(b); } });
      },
      async close() {
        if (port.readable.locked || port.writable.locked) throw new Error('the port is locked');
        log.push('close');
        out = null; frames = null;
      },
    };
    const device = { log, port, set: (k) => { knobs = { ...knobs, ...k }; }, say,
      end() { const o = out; out = null; o.close(); },
      garbage(on) { garbled = on; },
      jam() { port.close = async () => { throw new Error('the port is gone'); }; },
      unplug() { const o = out; out = null; o.error(new Error('The device has been lost.')); },
      serial: { async requestPort(o) { log.push(`asked ${o.filters[0].usbVendorId}:${o.filters[0].usbProductId}`); if (knobs.cancel) throw new Error('No port selected by the user.'); return port; } } };
    return device;
  }
  g.fakeFlipper = make;
  if (!g.navigator || !g.sessionStorage || !g.document) return;
  const absent = g.sessionStorage.getItem('fake-serial') === 'absent';
  g.__flipper = make();
  Object.defineProperty(g.navigator, 'serial', { value: absent ? undefined : g.__flipper.serial, configurable: true });
})(globalThis);
