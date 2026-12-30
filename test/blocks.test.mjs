// The receiver of devices as wasm makes of a stream with gaps exactly what it makes in Rust: the same
// whole-number samples, and the report native/tests/blocks.rs wrote. And the spectrum's peaks, as native/tests/spectrum.rs holds them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const json = (path) => JSON.parse(read(path));
await import('../src/carrier.js');
await import('../src/devices.js');
globalThis.window = globalThis; // dsp.js is the page's
await import('../src/whole.js');
await import('../src/dsp.js');
const { exports } = await WebAssembly.instantiate(new WebAssembly.Module(read('src/wasm/agdsp.wasm')), {});
const d = json('native/tests/data/blocks.json');
const said = json('native/tests/data/blocks-said.json');
const records = json('server/protocols.json').protocols;

function air() {
  const n = d.blocks * d.block;
  const on = new Uint8Array(n);
  for (const start of d.sends_at) {
    let at = start;
    records.find((r) => r.id === d.record).example.runs.forEach((us, k) => {
      const end = at + Math.round((us * d.rate) / 1e6);
      on.fill(k % 2 ? 0 : 1, at, end);
      at = end;
    });
  }
  let { seed } = d;
  const value = (sends, k) => {
    seed = (seed * 48271) % 2147483647;
    return (seed % (2 * d.noise + 1)) - d.noise + (sends ? d.carrier[k % 16] : 0);
  };
  const iq = new Int8Array(2 * n);
  for (let i = 0; i < n; i += 1) { iq[2 * i] = value(on[i], i); iq[2 * i + 1] = value(on[i], i + 12); }
  return iq;
}
const iq = air();

test('a stream with gaps is read in the page as it is in Rust', async (t) => { for (const [n, c] of d.cases.entries()) await t.test(c.name, () => {
  for (const bytes of [true, false]) {
    const rx = globalThis.WaveglassDevices.receiver(exports, d.rate, records);
    let start = 0; let epoch = 0;
    for (let k = 0; k < d.blocks; k += 1) {
      if (c.epochs?.includes(k)) { epoch += 1; start = k; }
      if (c.lost?.includes(k)) continue;
      const b = iq.subarray(2 * k * d.block, 2 * (k + 1) * d.block);
      const centre = d.centre + (k >= c.retuned ? 100000 : 0);
      const args = [centre, 1000 + ((k + 1) * d.block) / d.rate, (k - start) * d.block, epoch];
      for (let twice = c.twice?.includes(k) ? 2 : 1; twice > 0; twice -= 1) {
        if (bytes) rx.feedBytes(b, ...args); else rx.feed(Float32Array.from(b, (x) => x / 128), ...args);
      }
    }
    assert.deepEqual(rx.report(), said[n]);
    rx.free();
  }
}); });

test('a peak of the page is where its tone is, and at the edge of the band in the middle of its bin', () => {
  const [rate, centre, size] = [2e6, 100e6, 4096];
  const look = (hz) => {
    const i8 = new Int8Array(8 * size);
    for (let i = 0; i < 4 * size; i += 1) { const a = 2 * Math.PI * ((hz / rate) * i % 1); i8[2 * i] = Math.round(90 * Math.cos(a)); i8[2 * i + 1] = Math.round(90 * Math.sin(a)); }
    const s = globalThis.WaveglassDsp.spectrum(exports, size, 1024);
    s.feed(i8);
    const { peaks } = s.take(centre, rate);
    s.free();
    return peaks;
  };
  for (const hz of [123456, -654321, 400100]) assert.ok(Math.abs(look(hz)[0].hz - centre - hz) < 20, `${hz}: ${look(hz)[0].hz}`);
  assert.equal(look(-rate / 2).find((p) => p.bin === 0).hz, centre - rate / 2 + rate / 2048);
});

/** A tar of these files, as SigMF asks for one. */
function tar(files) {
  const parts = files.flatMap(([name, bytes]) => {
    const head = Buffer.alloc(512);
    head.write(name); head.write(`${bytes.length.toString(8).padStart(11, '0')}\0`, 124); head.write(' '.repeat(8), 148); head.write('0', 156); head.write('ustar\x0000', 257);
    head.write(`${head.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `, 148);
    return [head, bytes, Buffer.alloc((512 - (bytes.length % 512)) % 512)];
  });
  return new Uint8Array(Buffer.concat([...parts, Buffer.alloc(1024)]));
}
test('a saved cut opened in the page says what the stream itself said', () => {
  const missing = 3 * d.block;
  const meta = { global: { 'core:datatype': 'ci8', 'core:version': '1.2.6', 'core:sample_rate': d.rate }, captures: [
    { 'core:sample_start': 0, 'core:frequency': d.centre }, { 'core:sample_start': d.block, 'core:global_index': d.block + missing, 'core:frequency': d.centre }], annotations: [] };
  const archive = tar([['a.sigmf-meta', Buffer.from(JSON.stringify(meta))], ['a.sigmf-data', Buffer.from(iq.buffer)]]);
  const { recording, ...again } = globalThis.WaveglassDevices.replay(exports, archive, records);
  const rx = globalThis.WaveglassDevices.receiver(exports, d.rate, records);
  for (let k = 0; k < d.blocks; k += 1) {
    const first = k * d.block + (k ? missing : 0);
    rx.feedBytes(iq.subarray(2 * k * d.block, 2 * (k + 1) * d.block), d.centre, (first + d.block) / d.rate, first);
  }
  const live = rx.report();
  assert.ok(live.devices.length > 0 && live.gaps === 1);
  // the pieces are cut elsewhere, so a time may differ in its last bits
  const near = (r) => JSON.parse(JSON.stringify(r), (_, v) => (typeof v === 'number' ? Number(v.toPrecision(6)) : v));
  assert.deepEqual(near(again), near(live));
  assert.deepEqual([recording.parts.length, recording.rate], [2, d.rate]);
  assert.throws(() => globalThis.WaveglassDevices.replay(exports, new Uint8Array(600), records), /not a tar archive/);
});

/** The receiver's Worker (src/devices.js `apart`) in this process: its own program, its messages one after another. */
function worker(t) {
  const made = [];
  t.mock.method(globalThis.URL, 'createObjectURL', (blob) => blob);
  t.mock.method(globalThis.URL, 'revokeObjectURL', () => {});
  globalThis.Worker = class {
    constructor(blob) {
      const self = {};
      made.push(this);
      const say = (data) => this.onmessage({ data: structuredClone(data) });
      this.ready = blob.text().then((text) => { new Function('self', 'postMessage', `with (self) { ${text} }`)(Object.assign(self, { onmessage: null }), say); return self; });
    }
    postMessage(data) { this.ready = this.ready.then(async (self) => { try { await self.onmessage({ data }); } catch { /* a rejection in a Worker reaches no onerror */ } return self; }); }
    terminate() { this.ended = true; }
  };
  t.after(() => { delete globalThis.Worker; });
  return made;
}
const module = new WebAssembly.Module(read('src/wasm/agdsp.wasm'));
/** With one more that asks for no width around its carrier: the page hands over a span no receiver works at. */
const narrow = [...records, { ...records.find((r) => r.id === d.record), id: 'narrow', radio: { kind: 'ook', mhz: 400, within: 0 } }];
test('a block its receiver cannot take is answered with the reason, and the ones after it are heard', async (t) => {
  const [made, hz] = [worker(t), d.centre];
  const ear = globalThis.WaveglassDevices.apart(module, narrow);
  const block = iq.subarray(0, 2 * d.block);
  assert.equal(ear.heard(d.rate, 1e6), null, 'nobody sends there');
  ear.offer(block, d.rate, 1e6);
  const at = 400e6;
  for (let k = 0; k < 20; k += 1) { ear.offer(block, 2, at); await made[0].ready; } // no receiver works at two samples a second
  const failed = ear.heard(2, at);
  assert.deepEqual([failed.lost, failed.error, failed.devices], [0, 'no device receiver at 2 samples a second', []]);
  for (let k = 0; k < d.blocks; k += 1) { ear.offer(iq.subarray(2 * k * d.block, 2 * (k + 1) * d.block), d.rate, hz); await made[0].ready; }
  const well = ear.heard(d.rate, hz);
  assert.ok(well.devices.length > 0 && !('error' in well) && well.lost === 0, JSON.stringify(well));
  ear.offer(block, 2 * d.rate, hz); // another rate: another receiver, and what it says is its own
  await made[0].ready;
  assert.deepEqual(ear.heard(d.rate, hz).devices, []);
  ear.close();
  assert.equal(made[0].ended, true);
});
test('a file is read piece by piece in its Worker, and never asked for as a whole', async (t) => {
  const made = worker(t);
  const MIB = 2 ** 20;
  const most = { bytes: 0, slices: 0 };
  /** A file of silence, twenty-four times as long as a piece; only a part of it can be read. */
  const file = { name: 'long.cs8', size: 24 * MIB, arrayBuffer() { throw new Error('the whole file was asked for'); }, stream() { throw new Error('the whole file was asked for'); },
    slice(from = 0, to = this.size) {
      const n = Math.min(to, this.size) - from;
      [most.bytes, most.slices] = [Math.max(most.bytes, n), most.slices + 1];
      return { size: n, arrayBuffer: async () => new ArrayBuffer(n) };
    } };
  const shares = [];
  const is = await globalThis.WaveglassDevices.recorded(module, records, file, { format: 'cs8', rate: 8e6, centre: 433.92e6 }, { shares: (s) => shares.push(s) });
  assert.deepEqual([is.status, is.seconds], ['no_match', 1.573]);
  assert.deepEqual(most, { bytes: MIB, slices: 49 }, 'one piece to see what it is, then all of it twice');
  assert.ok(shares.every((s, i) => s >= (shares[i - 1] || 0) && s <= 1));
  assert.equal(made[0].ended, true);
});
test('a file the browser no longer reads is said in our words, with what to do, in both languages', async (t) => {
  const made = worker(t);
  const refused = async () => { throw new DOMException('The requested file could not be read, typically due to permission problems', 'NotReadableError'); };
  let pieces = 0;
  const file = { name: 'changed.cs8', size: 3 * 2 ** 20, slice: (from, to) => { pieces += 1; return { arrayBuffer: pieces < 3 ? async () => new ArrayBuffer(Math.min(to, 3 * 2 ** 20) - from) : refused }; } };
  const why = await globalThis.WaveglassDevices.recorded(module, records, file, { format: 'cs8', rate: 8e6, centre: 433.92e6 }).then(() => 'read', (e) => e.message);
  assert.equal(why, 'the file can no longer be read: it may have been changed or moved, so choose it once more');
  assert.match(JSON.parse(read('i18n/cs.json')).messages[why], /vyberte ho prosím znovu/);
  assert.deepEqual([pieces, made[0].ended], [3, true]);
  // what fails in the reader itself is no fault of the file
  assert.equal(await globalThis.WaveglassDevices.recorded(new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])), records, file, {}).then(() => 'read', (e) => e.message), 'the file could not be read');
});
test('a Worker that does not start is said, and the blocks it never takes are counted as lost', (t) => {
  const [made, at] = [worker(t), d.centre];
  const ear = globalThis.WaveglassDevices.apart(module, records);
  made[0].postMessage = () => {};
  for (let k = 0; k < 10; k += 1) ear.offer(iq.subarray(0, 32), d.rate, at);
  for (const [message, is] of [['', 'the Worker did not start'], ['blocked by the page\'s policy', 'blocked by the page\'s policy']]) {
    made[0].onerror({ message });
    assert.deepEqual([ear.heard(d.rate, at).error, ear.heard(d.rate, at).lost], [is, 2]);
  }
});
