// The measurement of recordings (scripts/captures.mjs), on recordings made here from the records' own
// examples: the real ones have no licence and are on nobody's build machine.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test as check } from 'node:test'; // the name the existence matrix reads
import { fileURLToPath } from 'node:url';
import { agrees, outcome } from '../scripts/captures.mjs';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const json = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const { protocols } = json('server/protocols.json');

/** A recording of 8-bit samples in which a carrier is keyed by these runs, a little off the centre. */
function recorded(runs, rate = 250000) {
  const total = Math.round((runs.reduce((a, b) => a + b, 0) / 1e6 + 0.1) * rate);
  let seed = 5;
  const out = new Uint8Array(2 * total).map(() => { seed = (seed * 48271) % 2147483647; return 126 + (seed % 4); });
  let at = 0.05 * rate;
  runs.forEach((us, k) => {
    const n = (us * rate) / 1e6;
    if (k % 2 === 0) for (let i = Math.round(at); i < Math.round(at + n); i += 1) { out[2 * i] = 127.5 + 60 * Math.cos(i * 0.5); out[2 * i + 1] = 127.5 + 60 * Math.sin(i * 0.5); }
    at += n;
  });
  return out;
}

check('a reading is held against every field both name, and against none it is no proof', () => {
  assert.ok(agrees({ temperature: 20.3, humidity: 65 }, { temperature_F: 68.6, humidity: 65 }));
  assert.ok(!agrees({ temperature: 20.3, humidity: 65 }, { temperature_C: 20.3, humidity: 64 }));
  assert.ok(agrees({ battery_ok: true, id: 5 }, { battery_ok: 1, id: 5 }));
  assert.ok(!agrees({ battery_ok: true }, { battery_ok: 0 }));
  assert.ok(agrees({ id: 0x6f4770 }, { id: '6f4770' }) && !agrees({ id: 0x6f4770 }, { id: '6f4771' }), 'a number written in hexadecimal');
  assert.ok(agrees({ wind: 1.44, gust: 2.52 }, { wind_avg_m_s: 0.4, wind_max_m_s: 0.7 }), 'metres a second are kilometres an hour');
  const kaku = { model: 'KlikAanKlikUit-Switch', unit: 1, group_call: 'No', command: 'On' };
  assert.ok(agrees({ channel: 2, group: false, on: true }, kaku) && !agrees({ channel: 1, group: false, on: true }, kaku) && !agrees({ channel: 2, group: false, on: false }, kaku));
  const nexa = { model: 'Nexa-Security', channel: 1, unit: 2, group: 0, state: 'OFF' };
  assert.ok(agrees({ channel: 10, group: false, on: false }, nexa) && !agrees({ channel: 7, group: false, on: false }, nexa));
  const x10 = (state, id) => ({ model: 'X10-RF', state, id, channel: 'B' });
  assert.ok(agrees({ button: 19 }, x10('DIM', 0)) && agrees({ button: 4 }, x10('OFF', 1)) && !agrees({ button: 0 }, x10('OFF', 1)) && !agrees({ button: 0 }, x10('ON', 2)));
  assert.ok(agrees({ message: 132 }, { model: 'X10-Security', code: '84' }) && !agrees({ message: 4 }, { model: 'X10-Security', code: '84' }));
  assert.ok(!agrees({ rain: 3 }, { state: 'open' }), 'nothing in common');
});

check('what became of a recording has one name', () => {
  const says = (devices, ambiguous = 0) => outcome({ devices, ambiguous }, [{ temperature_C: 20 }], 'ours', 'chip');
  const ours = (temperature) => ({ protocol: 'ours', values: { temperature } });
  assert.deepEqual([says([ours(20)]), says([ours(50)]), says([{ protocol: 'x', values: {} }]), says([{ protocol: 'chip', values: {} }]), says([], 1), says([])],
    ['right', 'wrong', 'foreign', 'unread', 'open', 'unread']);
  assert.equal(outcome({ devices: [{ protocol: 'gust', values: { gust: 5.76 } }], ambiguous: 0 }, [{ wind_max_m_s: 1.6 }], ['wind', 'gust']), 'right', 'a device whose messages are records of their own');
  assert.equal(outcome({ devices: [], ambiguous: 0 }, [{ id: 5, clock: '12:00' }], 'ours'), 'other_frame');
});

check('recordings are read from their samples, counted by protocol, and a false reading is counted too', () => {
  const dir = mkdtempSync(join(tmpdir(), 'captures-'));
  const put = (name, id, published) => {
    mkdirSync(join(dir, 'tests/a'), { recursive: true });
    writeFileSync(join(dir, 'tests/a', `${name}.cu8`), recorded(protocols.find((p) => p.id === id).example.runs));
    if (published) writeFileSync(join(dir, 'tests/a', `${name}.json`), `${JSON.stringify(published)}\n`);
  };
  const run = (...a) => spawnSync(process.execPath, [join(root, 'scripts/captures.mjs'), ...a], { encoding: 'utf8' });
  try {
    put('g1', 'wh2', { model: 'Fineoffset-WH2', temperature_C: -8.5, humidity: 41 });
    put('g2', 'wh2', { model: 'Fineoffset-WH2', temperature_C: 8.5, humidity: 41 });
    put('g3', 'wh5', { model: 'Fineoffset-WH5', temperature_C: 22.5 });
    put('g4', 'rubicson', { model: 'Somebody-Else', id: 1 });
    put('g5', 'ev1527', { model: 'Kerui-Security', id: 1 });
    put('g6', 'nexus-th');
    put('g7_868M', 'wh2', { model: 'Fineoffset-WH2' });
    const out = join(dir, 'captures.json');
    const r = run('--from', dir, '--out', out);
    assert.equal(r.status, 0, r.stderr);
    const got = JSON.parse(readFileSync(out, 'utf8'));
    const { wh2, wh5 } = got.protocols;
    assert.deepEqual([wh2.recordings, wh2.right, wh2.wrong, wh5.open], [2, 1, 1, 1]);
    assert.deepEqual(got.others, { recordings: 3, devices: 3, read_as_ours: { rubicson: ['Somebody-Else'], 'nexus-th': ['nothing published'] } });
    assert.equal(run('--from', join(dir, 'nowhere')).status, 2);
    assert.equal(run().status, 2);
  } finally { rmSync(dir, { recursive: true }); }
});

check('the kept counts add up, and name protocols that are here', () => {
  const { protocols: measured } = json('protocols/captures.json');
  for (const [id, p] of Object.entries(measured)) {
    assert.ok(protocols.some((r) => r.id === id), id);
    assert.equal(p.right + p.wrong + p.open + p.unread + p.other_frame + p.foreign, p.recordings, id);
  }
  for (const id of Object.values({ ...json('protocols/sources/models.json').models, ...json('protocols/sources/models.json').same_frame }).flat()) assert.ok(protocols.some((r) => r.id === id), id);
});
