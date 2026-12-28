// The confusion check (scripts/confusion.mjs), on recordings made here from the records' own examples: the real ones
// have no licence and are on nobody's build machine.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { judge, measure, run, told } from '../scripts/confusion.mjs';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const json = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const { protocols } = json('server/protocols.json');
const models = json('protocols/sources/models.json');
const of = (id) => protocols.find((p) => p.id === id);

/** A recording of 8-bit samples in which a carrier is keyed by these runs, `off` hertz from the centre. */
function recorded(runs, off = 20000, rate = 250000) {
  const total = Math.round((runs.reduce((a, b) => a + b, 0) / 1e6 + 0.1) * rate);
  let seed = 5;
  const out = new Uint8Array(2 * total).map(() => { seed = (seed * 48271) % 2147483647; return 126 + (seed % 4); });
  let at = 0.05 * rate;
  const turn = (2 * Math.PI * off) / rate;
  runs.forEach((us, k) => {
    const n = (us * rate) / 1e6;
    if (k % 2 === 0) for (let i = Math.round(at); i < Math.round(at + n); i += 1) { out[2 * i] = 127.5 + 60 * Math.cos(i * turn); out[2 * i + 1] = 127.5 + 60 * Math.sin(i * turn); }
    at += n;
  });
  return out;
}

test('a recording is wrong as soon as one device is named that nobody published for it', () => {
  const report = (devices, ambiguous = 0) => ({ ambiguous, devices: devices.map(([protocol, values]) => ({ protocol, values })) });
  const nexus = [{ model: 'Nexus-TH', temperature_C: 20.1 }];
  const says = (r, published = nexus, beside) => judge(r, published, models, beside);
  assert.deepEqual(says(report([['nexus-th', { temperature: 20.1 }]])), { verdict: 'right', wrong: [] });
  assert.deepEqual(says(report([['nexus-th', { temperature: 20.1 }], ['wh2', {}]])), { verdict: 'wrong', wrong: ['wh2'] });
  assert.deepEqual(says(report([['nexus-th', { temperature: 31 }]])), { verdict: 'wrong', wrong: ['nexus-th'] }, 'its own device with another value');
  assert.deepEqual([says(report([], 1)).verdict, says(report([])).verdict], ['open', 'unread']);
  // a device whose messages are records of their own: any of them is its
  const mast = [{ model: 'AlectoV1-Wind', wind_avg_m_s: 1, wind_max_m_s: 1.6, wind_dir_deg: 135 }];
  assert.deepEqual(['alecto-v1-wind', 'alecto-v1-gust', 'alecto-v1-rain'].map((id) => says(report([[id, id.endsWith('gust') ? { gust: 5.76 } : { wind: 3.6 }]]), mast).verdict), ['right', 'right', 'wrong']);
  // the chip of a remote that is filed under its maker's name, and a neighbour that is known to be there
  assert.equal(says(report([['ev1527', { button: 2 }]]), [{ model: 'Kerui-Security', button: 7 }]).verdict, 'right');
  assert.deepEqual(says(report([['wh0530', {}]]), nexus, ['wh0530']), { verdict: 'unread', wrong: [] });
  assert.deepEqual(says(report([['nexus-th', { temperature: 31 }]]), nexus, ['nexus-th']), { verdict: 'right', wrong: [] }, 'another one of the same make');
});

test('recordings are counted by family, and one wrong recording is told by both names', () => {
  const one = (f, published, devices, ambiguous = 0) => ({ f, published, report: { ambiguous, devices } });
  const wh2 = { model: 'Fineoffset-WH2', temperature_C: 20 };
  const all = measure([one('a', [], []), one('b', [wh2], [{ protocol: 'wh2', values: { temperature: 20 } }]), one('c', [wh2], [{ protocol: 'wh5', values: {} }]), one('d', [{ model: 'Nexus-TH' }], [], 1),
    one('e', [{ model: 'Bell' }], [{ protocol: 'ht12e', values: {} }]), one('f', [{ model: 'Fan' }], [])], { records: protocols, models });
  assert.deepEqual(all.families.wh2, { recordings: 2, right: 1, open: 0, unread: 0, wrong: 1, taken_for: { wh5: 1 } });
  const { wrong, lines } = told(all);
  assert.equal(wrong, 2);
  assert.deepEqual(lines, ['nexus-th: right 0, open 1, unread 0, wrong 0 of 1', 'wh2: right 1, open 0, unread 0, wrong 1 of 2 <- taken for wh5 (1)', 'no record is for Bell: right 0, open 0, unread 0, wrong 1 of 1 <- taken for ht12e (1)',
    'all families: right 1, open 1, unread 0, wrong 1 of 3', '2 devices without a record: right 0, open 0, unread 1, wrong 1 of 2', '1 recordings nobody described are not judged']);
});

test('the command judges the recordings it is given, and without them says loudly that it checked nothing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'waveglass-confusion-'));
  try {
    mkdirSync(join(dir, 'tests'));
    const put = (name, bytes, says) => { writeFileSync(join(dir, 'tests', `${name}.cu8`), bytes); if (says) writeFileSync(join(dir, 'tests', `${name}.json`), `${JSON.stringify(says)}\n`); };
    const { runs, values } = of('vauno-en8822').example;
    put('a', recorded(runs), { model: 'Vauno-EN8822C', temperature_C: values.temperature, humidity: values.humidity });
    put('b', recorded(runs));
    // a second family, elsewhere in the band
    put('c', recorded(of('lacrosse-tx141-bv3').example.runs, 80000), { model: 'LaCrosse-TX141Bv3', temperature_C: of('lacrosse-tx141-bv3').example.values.temperature });
    put('d_868M', recorded(runs), { model: 'Nexus-TH' });
    const out = join(dir, 'all.json');
    const good = await run(['--from', dir, '--out', out], root);
    assert.deepEqual([good.code, good.lines.slice(0, 2), good.lines.at(-1)], [0, ['lacrosse-tx141-bv3: right 1, open 0, unread 0, wrong 0 of 1', 'vauno-en8822: right 1, open 0, unread 0, wrong 0 of 1'], '1 recordings nobody described are not judged']);
    // in parts it is the same, and the same parts give what scripts/captures.mjs counts
    const parts = [1, 2, 3].map((k) => join(dir, `part-${k}.json`));
    for (const [k, p] of parts.entries()) await run(['--from', dir, '--part', `${k + 1}/3`, '--out', p], root);
    const [counts, alone] = [join(dir, 'counts.json'), join(dir, 'alone.json')];
    assert.deepEqual(await run(['--captures', counts, '--sum', ...parts.toReversed()], root), good);
    assert.equal(spawnSync(process.execPath, [join(root, 'scripts/captures.mjs'), '--from', dir, '--out', alone]).status, 0);
    assert.equal(readFileSync(counts, 'utf8'), readFileSync(alone, 'utf8'));
    put('a', recorded(runs), { model: 'Somebody-Else', temperature_C: 1 });
    // as a command: wrong is exit 1, one part has only its own files, and another set of records may be asked
    const script = (args, env = {}) => spawnSync(process.execPath, [join(root, 'scripts/confusion.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, RTL_433_TESTS: '', ...env } });
    const bad = script(['--part', '1/3'], { RTL_433_TESTS: dir });
    assert.deepEqual([bad.status, bad.stdout.split('\n')[0]], [1, 'no record is for Somebody-Else: right 0, open 0, unread 0, wrong 1 of 1 <- taken for vauno-en8822 (1)'], bad.stderr);
    writeFileSync(join(dir, 'few.json'), JSON.stringify({ protocols: [of('nexus-th')] }));
    assert.equal(script(['--from', dir, '--records', join(dir, 'few.json')]).status, 0);
    const none = script([]);
    assert.deepEqual([none.status, /SKIPPED, NOTHING WAS CHECKED/.test(none.stdout)], [0, true]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
