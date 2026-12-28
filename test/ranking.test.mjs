// The measurement of the ranking (scripts/ranking.mjs) on recordings made here: the real ones are not in this repository.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { before, bursts } from '../scripts/ranking.mjs';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const { protocols } = JSON.parse(readFileSync(join(root, 'server/protocols.json')));
/** Runs as the samples of a cu8 file, with silence around them. */
const recorded = (runs) => {
  const levels = [[0, 40000], ...runs.map((us, i) => [i % 2 ? 0 : 1, us]), [0, 40000]];
  return Buffer.from(levels.flatMap(([on, us]) => Array.from({ length: 2 * Math.round(us / 4) }, (_, k) => (k % 2 ? 128 : on ? 220 : 129))));
};

test('the pulses and gaps of a recording are found, each to two samples', () => {
  const { runs } = protocols.find((p) => p.id === 'nexus-th').example;
  const [got, ...more] = bursts(recorded(runs));
  assert.deepEqual([got.length, more.length], [runs.length, 0]);
  got.forEach((us, i) => assert.ok(Math.abs(us - runs[i]) <= 8, `${i}: ${us} for ${runs[i]}`));
  assert.equal(bursts(recorded([...runs, 20000, ...runs])).length, 2, 'a long silence parts them');
  assert.deepEqual(bursts(Buffer.alloc(4000, 128)), [], 'silence has none');
  assert.equal(bursts(recorded(runs).subarray(20000, 60000)).length, 1, 'one that is cut off is still one');
});

test('a record stands before the right one when it fits as well, unless it is timed alike', () => {
  const of = (id) => protocols.find((p) => p.id === id);
  const ranked = [{ protocol: 'rubicson', fit: 0.9 }, { protocol: 'prologue', fit: 0.9 }, { protocol: 'nexus-th', fit: 0.9 }];
  assert.equal(before(ranked, of('nexus-th'), protocols), 1, 'Rubicson and Nexus-TH are timed alike');
  assert.equal(before(ranked, of('wh2'), protocols), 3, 'one that is not ranked is last');
});

test('the command counts each half and keeps no sample', () => {
  const dir = mkdtempSync(join(tmpdir(), 'waveglass-ranking-'));
  try {
    const models = JSON.parse(readFileSync(join(root, 'protocols/sources/models.json'))).models;
    mkdirSync(join(dir, 'tests'));
    const give = (name, id, runs) => {
      const model = Object.keys(models).find((m) => models[m] === id) || 'nobody knows it';
      writeFileSync(join(dir, 'tests', `${name}.cu8`), runs ? recorded(runs) : Buffer.alloc(4000, 128));
      writeFileSync(join(dir, 'tests', `${name}.json`), `${JSON.stringify({ model })}\n`);
    };
    for (let k = 0; k < 6; k += 1) give(`g${k}`, 'gt-wt-03', protocols.find((p) => p.id === 'gt-wt-03').example.runs);
    give('silent', 'gt-wt-03');
    give('other', 'none');
    const out = join(dir, 'out.json');
    execFileSync('node', [join(root, 'scripts/ranking.mjs'), '--from', dir, '--out', out]);
    const got = JSON.parse(readFileSync(out));
    assert.deepEqual([got.tuned.recordings + got.held_out.recordings, got.tuned.first + got.held_out.first, got.without_a_burst], [6, 6, 1]);
    assert.equal(spawnSync('node', [join(root, 'scripts/ranking.mjs')]).status, 2);
  } finally { rmSync(dir, { recursive: true }); }
});
