// What a Flipper Zero and this page say to each other over its USB serial port: flipperzero-protobuf's
// messages, each a length and then its fields. A number is a varint: seven bits a byte, the least
// first, the top bit set while more follow (proofs/Waveglass/Flipper.lean: read back, it is the same).
//
//   main(id, kind, body)       one request's bytes, its length in front
//   fields(bytes)              [[field, value], …]: a number, or the bytes of a text or a message
//   framer()(bytes)            the whole messages that arrived with these bytes, as read() gives them
//   lit(frame, x, y)           is this pixel of a 128 x 64 screen frame dark?
(function (g) {
  'use strict';
  const WIDTH = 128;
  const HEIGHT = 64;
  // PB.Main's fields: what a message is
  const KIND = { stop: 19, ping: 5, info: 32, infoIs: 33, power: 44, powerIs: 45, list: 7, listIs: 8, read: 9, readIs: 10,
    start: 16, exit: 47, load: 48, press: 49, release: 50, error: 63, errorIs: 64, stream: 20, streamOff: 21, frame: 22, key: 23 };
  const LONGEST = 65536; // a message longer than any the firmware sends: the stream lost its place

  const say = (text) => text; // said in English here; the page shows it in its reader's language (heard)
  const unread = () => new Error(say('the Flipper sent a message this page cannot read'));

  function varint(n) {
    const out = [];
    let rest = n;
    while (rest >= 128) { out.push((rest % 128) + 128); rest = Math.floor(rest / 128); }
    out.push(rest);
    return out;
  }
  /** The number at `at` and where the next byte is, or null when it is not all here. */
  function readVarint(bytes, at) {
    let n = 0;
    let unit = 1;
    for (let i = at; i < bytes.length; i++) {
      n += (bytes[i] % 128) * unit;
      if (bytes[i] < 128) return { n, next: i + 1 };
      unit *= 128;
    }
    return null;
  }
  const number = (field, n) => [...varint(field * 8), ...varint(n)];
  function block(field, value) {
    const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
    return [...varint(field * 8 + 2), ...varint(bytes.length), ...bytes];
  }
  function main(id, kind, body = []) {
    const message = [...number(1, id), ...block(kind, body)];
    return Uint8Array.from([...varint(message.length), ...message]);
  }
  function fields(bytes) {
    const out = [];
    let at = 0;
    while (at < bytes.length) {
      const key = readVarint(bytes, at);
      const wire = key ? key.n % 8 : 7;
      const v = (wire === 0 || wire === 2) && readVarint(bytes, key.next);
      if (!v || (wire === 2 && v.next + v.n > bytes.length)) throw unread();
      at = wire === 2 ? v.next + v.n : v.next;
      out.push([Math.floor(key.n / 8), wire === 2 ? bytes.subarray(v.next, at) : v.n]);
    }
    return out;
  }
  /** One message: whose answer it is, its status, whether more follow, what it is and its fields. */
  function read(bytes) {
    const m = { id: 0, status: 0, more: false, kind: 0, body: [] };
    for (const [field, value] of fields(bytes)) {
      if (field === 1) m.id = value;
      else if (field === 2) m.status = value;
      else if (field === 3) m.more = value === 1;
      else { m.kind = field; m.body = fields(value); }
    }
    return m;
  }
  function framer() {
    let held = new Uint8Array(0);
    return (bytes) => {
      const all = new Uint8Array(held.length + bytes.length);
      all.set(held);
      all.set(bytes, held.length);
      const out = [];
      let at = 0;
      for (;;) {
        const size = readVarint(all, at);
        if (size && size.n > LONGEST) throw unread();
        if (!size || size.next + size.n > all.length) break;
        at = size.next + size.n;
        out.push(read(all.subarray(size.next, at)));
      }
      held = all.slice(at);
      return out;
    };
  }
  const value = (body, field, otherwise) => { const f = body.find(([k]) => k === field); return f ? f[1] : otherwise; };
  const text = (body, field) => new TextDecoder().decode(value(body, field, new Uint8Array(0)));
  // the screen's memory is eight rows a byte, the lowest bit on top
  const lit = (frame, x, y) => ((frame[x + (y >> 3) * WIDTH] >> (y & 7)) & 1) === 1;

  g.WaveglassFlipperWire = { KIND, WIDTH, HEIGHT, varint, readVarint, number, block, main, fields, framer, value, text, lit };
})(globalThis);
