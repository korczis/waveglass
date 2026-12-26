// The page's way to the memory of the radio (src/survey.js), over the wasm it ships.
// Run: node --test test/survey.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../src/bands.js';
import '../src/survey.js';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url));
const wasm = read('src/wasm/survey.wasm');
const { bands } = JSON.parse(read('server/bands.json'));
const frame = (t, peaks) => ({ t, freq: 98e6, rate: 2.4e6, floor: -90, db: Array(1024).fill(-90), peaks });

test('it remembers, forgets with another radio, and says what is wrong', async () => {
  const s = await globalThis.WaveglassSurvey({ wasm, bands, here: () => 0 });
  for (let t = 1; t < 5; t++) s.see(frame(t, [{ hz: 98.4e6, db: -40, name: 'A' }]));
  const { emissions: [one] } = s.ask('emissions', {});
  assert.deepEqual([one.mhz, one.name, one.band, one.state, one.heard, one.looks], [98.4, 'A', 'FM broadcast', 'active', 4, 4]);
  assert.throws(() => s.ask('emissions', { colour: 1 }), /emissions takes no colour/);
  s.begin();
  assert.deepEqual(s.ask('emissions').emissions, []);
});
test('a tool watches as long as it is asked, and refuses before it does', async () => {
  const slept = [];
  const s = await globalThis.WaveglassSurvey({ wasm, bands, sleep: async (n) => { slept.push(n); s.see(frame(1, [{ hz: 98.4e6, db: -40 }])); } });
  assert.equal((await s.watch('explain', { mhz: 98.4, seconds: 3 })).emission.mhz, 98.4);
  await assert.rejects(s.watch('explain', {}), /mhz must be a number/);
  assert.deepEqual(slept, [3]);
  const own = await globalThis.WaveglassSurvey({ wasm, bands });
  assert.equal((await own.watch('changes', { seconds: 0.01 })).new.length, 0);
});
