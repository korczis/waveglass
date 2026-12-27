// The receiver of devices as wasm makes of a stream with gaps exactly what it makes in Rust: the same
// whole-number samples, and the report native/tests/blocks.rs wrote. And the spectrum's peaks, as native/tests/spectrum.rs holds them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const json = (path) => JSON.parse(read(path));
await import('../src/devices.js');
globalThis.window = globalThis; // dsp.js is the page's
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
