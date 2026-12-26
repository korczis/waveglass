// The receiver of devices as wasm makes of a stream with gaps exactly what it makes in Rust: the same
// whole-number samples, and the report native/tests/blocks.rs wrote.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const json = (path) => JSON.parse(read(path));
await import('../src/devices.js');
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
