// What this page may put on the air through a Flipper Zero, and how (ADR 0016). A recording on its card
// is read first, so the reader sees its frequency and protocol; a send needs their word for that very
// file, once; the key is held for a bounded time and always let go, whatever fails in between.
//
//   air = WaveglassFlipperAir(link)
//     air.facts(bytes)              { mhz, modulation, protocol } of a .sub file
//     air.refusal(facts)            why it is not sent from here, or ''
//     ticket = air.agree(path)      the reader agreed to send this file now: good for one send
//     air.send(ticket, seconds)     true when it was sent; air.stop() lets the key go sooner
(function (g) {
  'use strict';
  const W = g.WaveglassFlipperWire;
  const LEAST = 100; // ms
  const MOST = 10000;
  // The protocols the firmware marks SubGhzProtocolTypeDynamic: each press has its own code, so a
  // copy opens nothing and can put the owner's own remote out of step.
  const ROLLING = ['Alutech AT-4N', 'CAME Atomo', 'Faac SLH', 'Hay21', 'Hormann BiSecur', 'iDo 117/111', 'KeeLoq', 'KIA Seed',
    'KingGates Stylo4k', 'Nice FloR-S', 'Scher-Khan', 'Security+ 1.0', 'Security+ 2.0', 'Somfy Keytis', 'Somfy Telis', 'Star Line', 'X10'];
  const say = (text) => text; // said in English here; the page shows it in its reader's language (heard)
  const NOT_YET = 21; // the app has started and does not listen yet

  /** How long the key is held, ms: what was asked, within its bounds. */
  const hold = (ms) => Math.max(LEAST, Math.min(MOST, ms));
  /** One word, one send: `agree` replaces an older word, `take` uses it up. */
  function gate() {
    let word = 0;
    let open = false;
    return {
      agree() { word += 1; open = true; return word; },
      take(which) { const good = open && which === word; if (good) open = false; return good; },
    };
  }

  function facts(bytes) {
    const head = new TextDecoder().decode(bytes.subarray(0, 2048));
    const line = (key) => { const m = new RegExp(`^${key}: *(.+?)\\r?$`, 'm').exec(head); return m ? m[1] : ''; };
    return { mhz: Number(line('Frequency')) / 1e6, modulation: line('Preset').replace(/^FuriHalSubGhzPreset|Async$/g, ''), protocol: line('Protocol') };
  }
  function refusal({ mhz, protocol }) {
    if (!(mhz > 0) || !protocol) return say('this file names no frequency or no protocol');
    if (ROLLING.includes(protocol)) return say('a rolling code: a copy opens nothing and can put your own remote out of step');
    return '';
  }

  function make(link, { timer = setTimeout } = {}) {
    const words = gate();
    const paths = new Map();
    let letGo = null;
    async function load(path) {
      for (let tries = 0; ; tries++) {
        try { return await link.ask(W.KIND.load, W.block(1, path)); } catch (e) {
          if (e.status !== NOT_YET || tries === 10) throw e;
          await new Promise((done) => { timer(done, 100); });
        }
      }
    }
    return { facts, refusal,
      agree(path) {
        const ticket = words.agree();
        paths.clear();
        paths.set(ticket, path);
        return ticket;
      },
      async send(ticket, seconds) {
        if (!words.take(ticket)) return false;
        await link.ask(W.KIND.start, [...W.block(1, 'Sub-GHz'), ...W.block(2, 'RPC')]);
        try {
          await load(paths.get(ticket));
          try {
            await link.ask(W.KIND.press);
            await new Promise((done) => {
              const end = timer(done, hold(seconds * 1000));
              letGo = () => { clearTimeout(end); done(); };
            });
          } finally {
            letGo = null;
            await link.ask(W.KIND.release).catch(() => {}); // a press it refused has nothing to let go
          }
        } finally { await link.ask(W.KIND.exit).catch(() => {}); } // leaving the app ends a transmission too
        return true;
      },
      stop() { if (letGo) letGo(); },
    };
  }
  g.WaveglassFlipperAir = Object.assign(make, { hold, gate, ROLLING });
  /** What the receiver printed, as packets: { name, bits, key, about }. Each begins with its protocol and
   *  length ("Princeton 24bit"); a text that does not is kept whole, so nothing heard is lost. */
  g.WaveglassFlipperAir.packets = (text) => {
    const out = [];
    // KeeLoq ends without a line end, so its repeat follows on the same line;
    // dots stand for a receiver that fell behind, colours for a terminal
    for (const raw of text.replace(/\x1b\[[\d;]*m/g, '').replace(/KeeLoq \d+bit/g, '\n$&').split(/[\r\n]+/)) {
      const line = raw.replace(/^\.+/, '').trim();
      if (!line) continue;
      const head = /^([^:]+?) (\d+) ?b(?:its?)?$/i.exec(line);
      if (head) out.push({ name: head[1], bits: Number(head[2]), key: '', about: [] });
      else if (!out.length) out.push({ name: line, bits: 0, key: '', about: [] });
      else {
        const p = out.at(-1);
        const key = p.key ? null : /^Key: ?(?:0x)?([\dA-F]+)$/i.exec(line);
        if (key) p.key = key[1]; else p.about.push(line);
      }
    }
    return out.map((p) => ({ ...p, about: p.about.join(' · ') }));
  };
})(globalThis);
