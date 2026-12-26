// The burst waveform (scripts/waveform.mjs): the OOK step line a record draws from its own
// example.runs. Run with `node test/waveform.test.mjs`. Every record in the build is drawn, so a
// protocol added to protocols/ is held here without a line written for it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { burstPoints, burstSvg } from '../scripts/waveform.mjs';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const { protocols } = JSON.parse(readFileSync(join(root, 'server/protocols.json'), 'utf8'));
const ev = protocols.find((p) => p.id === 'ev1527');

let failed = 0;
let held = 0;
const check = (name, fn) => {
  try { fn(); held += 1; console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message.slice(0, 600)); }
};

check('a real record draws from its own runs: high on, low off, nothing between', () => {
  const { points, totalUs } = burstPoints(ev.example.runs, { width: 600, height: 50 });
  assert.equal(totalUs, ev.example.runs.reduce((a, b) => a + b, 0));
  const levels = [...new Set(points.map(([, y]) => y))].sort((a, b) => a - b);
  assert.deepEqual(levels, [4, 46], 'on-off keying: two carrier levels, never an analogue value');
  for (let i = 1; i < points.length; i += 1) {
    assert.ok(points[i][0] >= points[i - 1][0], 'time never runs backwards');
  }
  assert.ok(Math.abs(points.at(-1)[0] - (600 - 4)) < 0.01, 'the burst fills the width');
  assert.equal(points[0][1], 4, 'a burst starts with the carrier on');
});

check('the svg is one labelled path a page can inline', () => {
  const svg = burstSvg(ev.example.runs);
  assert.match(svg, /^<svg [^>]*role="img"/);
  assert.match(svg, /<path d="M[0-9. LM]+" fill="none"/);
  assert.match(svg, /on-off-keyed burst of 201 runs over [0-9.]+ ms/);
  assert.match(svg, /<title>an on-off-keyed burst/);
});

check('an empty burst is drawn, not crashed', () => {
  const { points, totalUs } = burstPoints([]);
  assert.equal(totalUs, 0);
  assert.equal(points.length, 1, 'just the starting point, no runs');
  assert.match(burstSvg([]), /aria-label="an empty burst"/);
});

check('one run is a single level held to the end, with no step', () => {
  const { points } = burstPoints([1000], { width: 100, height: 60, pad: 0 });
  assert.deepEqual(points, [[0, 0], [100, 0]]);
});

check('every protocol in the build renders a path without error', () => {
  for (const p of protocols) {
    assert.ok(burstSvg(p.example.runs).includes('<path'), `${p.id} draws a path`);
  }
});

console.log(`waveform: ${held} held${failed ? `, ${failed} failed` : ''}`);
process.exit(failed ? 1 : 0);
