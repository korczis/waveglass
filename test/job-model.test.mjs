// What the form of a radio's job is made of (src/job-model.js), over the drivers, receivers and kinds this repository
// ships. Run: node --test test/job-model.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

await import('../src/gear/params.js');
await import('../src/job-model.js');
const { WaveglassParams: P, WaveglassJobModel: M } = globalThis;
const json = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const spec = json('server/jobs.json');
const { profiles } = json('server/profiles.json').registry;
const protocols = json('server/protocols.json').protocols.map(({ id }) => ({ id, title: id }));
const drivers = Object.fromEntries(readdirSync(new URL('../drivers', import.meta.url)).map((f) => [f.slice(0, -5), json(`drivers/${f}`)]));
const sources = (record, job = null) => ({ spec, record, profiles, protocols, job });
const kind = (id) => spec.kinds.find((k) => k.id === id);
const at = (params, place) => params.find((d) => d.at === place);

test('every kind makes good settings for every radio, with only what the kind and the radio have', () => {
  for (const [name, record] of Object.entries(drivers).filter(([, d]) => d.match)) {
    for (const k of M.offers(sources(record))) {
      const params = M.fields(k, sources(record));
      assert.deepEqual(params.map(P.wrong).filter(Boolean), [], `${name} ${k.id}`);
      assert.equal(new Set(params.map((d) => d.key)).size, params.length, `${name} ${k.id}: a key twice`);
      const names = new Set(params.filter((d) => d.at.startsWith('tuning.')).map((d) => d.at.split('.')[1]));
      for (const n of names) assert.ok(k.tuning.includes(n), `${name} ${k.id} ${n}`);
      assert.deepEqual(params.filter((d) => d.at.startsWith('tuning.gains.')).map((d) => d.id), record.gains.map((g) => g.id));
      assert.deepEqual(params.filter((d) => d.at.startsWith('tuning.switches.')).map((d) => d.id), record.switches.filter((s) => !s.powers_antenna).map((s) => s.id));
    }
  }
  assert.ok(Object.values(drivers).some((d) => (d.switches || []).some((s) => s.powers_antenna)), 'a driver has a switch that powers the antenna, and none was offered');
});

test('a radio too narrow for a kind is not offered it', () => {
  const narrow = { ...drivers.rtlsdr, rates: [240000], default_rate: 240000 };
  assert.deepEqual(M.offers(sources(narrow)).map((k) => k.id), ['listen', 'watch']);
  const fast = M.fields(kind('decode'), sources({ ...drivers.rtlsdr, rates: [240000, 2000000, 20000000], default_rate: 20000000 }));
  assert.deepEqual([at(fast, 'tuning.rate').options.map((o) => o.value), at(fast, 'tuning.rate').default], [[2000000], 2000000]);
});

test('a receiver has its own settings, and one this page does not know stays the one it was', () => {
  const params = M.fields(kind('listen'), sources(drivers.rtlsdr));
  assert.ok(params.filter((d) => d.needs).every((d) => d.at.startsWith('tuning.parameters.') && d.advanced));
  assert.deepEqual(new Set(params.filter((d) => d.at.startsWith('tuning.parameters.')).map((d) => d.kind)), new Set(['range', 'switch', 'choice']));
  const receiver = at(params, 'tuning.profile');
  assert.ok(receiver.options.length && !receiver.options.some((o) => o.value === 'waveglass.profile.analysis.spectrum'), 'what gives no sound is not listened with');
  const count = (profile) => at(M.fields(kind('listen'), sources(drivers.rtlsdr, { kind: 'listen', tuning: { profile } })), 'tuning.profile').options.length;
  assert.equal(count('wfm'), receiver.options.length, 'an older name is no other receiver');
  assert.equal(count(receiver.options[0].value), receiver.options.length);
  assert.equal(count('local.profile.mine'), receiver.options.length + 1);
  assert.equal(at(params, 'tuning.freq').advanced && at(params, 'tuning.listen').needed, true);
});

test('a value of a list has its unit, where it has one', () => {
  const own = { id: 'local.profile.x', label: 'X', gives: ['audio'], aliases: [], parameters: { tau: { label: 'Tau', default: 1, values: [1, 2] }, rolls: { label: 'Rolls', default: 5, values: [5], unit: 'ms' } } };
  const params = M.fields(kind('listen'), { ...sources(drivers.sim), profiles: [own] });
  assert.deepEqual(params.filter((d) => d.needs).map((d) => d.options[0].name), ['1', '5 ms']);
});

test('a form begins with the job, then with what the radio starts with, then with the driver\'s own', () => {
  const params = M.fields(kind('decode'), sources(drivers.hackrf));
  const start = { freq: 98e6, lna: 16, gains: { vga: 30 } };
  const job = { kind: 'decode', tuning: { freq: 434e6, gains: { lna: 8 } }, protocols: ['ev1527'], keep: { readings: 7 } };
  const [mine, fresh] = [M.values(params, { job, start }), M.values(params, { job: null, start })];
  assert.deepEqual([mine['tuning-freq'], mine['tuning-gains-lna'], mine['tuning-gains-vga'], mine.protocols, mine['keep-readings'], mine['keep-age-s']], [434e6, 8, 30, ['ev1527'], 7, 86400]);
  assert.deepEqual([fresh['tuning-freq'], fresh['tuning-gains-lna'], fresh.protocols, fresh['keep-readings']], [98e6, 16, undefined, 1000]);
  const listen = M.fields(kind('listen'), sources(drivers.hackrf));
  assert.equal(M.values(listen, { job: null, start: { mode: 'nfm' } })['tuning-profile'], 'nfm');
  assert.equal(M.values(listen, { job: null, start: { profile: 'am', mode: 'nfm' } })['tuning-profile'], 'am');
});

test('a receiver that the job names stands in the form as the job has it, not as the radio is saved', () => {
  const params = M.fields(kind('listen'), sources(drivers.hackrf));
  const nfm = profiles.find((p) => p.aliases.includes('nfm'));
  const width = params.find((d) => d.at === 'tuning.parameters.width' && d.needs.is[0] === nfm.id);
  const start = { profile: nfm.id, parameters: { width: 8000 } };
  const of = (job) => M.values(params, { job, start })[width.key];
  const tuning = { listen: 446056250, profile: nfm.id };
  assert.deepEqual([of({ kind: 'listen', tuning }), of({ kind: 'listen', tuning: { ...tuning, parameters: { width: 6000 } } }), of(null)], [nfm.parameters.width.default, 6000, 8000]);
});

test('what a form writes is the job it was made from, and what is left empty is not said', () => {
  for (const f of readdirSync(new URL('../examples/jobs', import.meta.url))) {
    const job = json(`examples/jobs/${f}`);
    const params = M.fields(kind(job.kind), sources(drivers.sim, job));
    const values = M.values(params, { job, start: {} });
    const works = P.allowed(params, (d) => P.fit(d, values[d.key]));
    const said = M.write(kind(job.kind), params, (d) => (works.has(d.key) ? P.fit(d, values[d.key]) : undefined), job);
    for (const [name, v] of Object.entries(job)) {
      if (name === 'protocols') assert.deepEqual(said[name].toSorted(), v.toSorted(), f); // in the order of the list
      else if (name === 'tuning' || name === 'keep') assert.deepEqual({ ...said[name], ...v, ...(v.profile && { profile: at(params, 'tuning.profile').options.find((o) => o.also.includes(v.profile)).value }) }, said[name], f);
      else assert.equal(said[name], v, `${f} ${name}`);
    }
  }
  const watch = kind('watch');
  assert.deepEqual(M.write(watch, [], () => 1, { on: false }), { kind: 'watch', on: false, tuning: {} });
  assert.deepEqual(M.write(watch, [], () => 1, { on: true }), { kind: 'watch', tuning: {} });
  assert.deepEqual(M.write(watch, [], () => 1, null), { kind: 'watch', tuning: {} });
});

test('a refusal finds its setting, among those in force', () => {
  const params = M.fields(kind('listen'), sources(drivers.rtlsdr));
  const works = new Set(params.filter((d) => !d.needs || d.needs.is.includes('waveglass.profile.analog.fm.voice')).map((d) => d.key));
  const key = (place) => { const d = M.about(params, place, works); return d && d.at; };
  assert.equal(key('tuning.listen'), 'tuning.listen');
  assert.deepEqual(M.about(params, 'tuning.parameters.width', works).needs.is, ['waveglass.profile.analog.fm.voice']);
  assert.match(key('tuning.gains'), /^tuning\.gains\./);
  assert.equal(M.about(M.fields(kind('decode'), sources(drivers.rtlsdr)), 'protocols.3', new Set(['protocols'])).at, 'protocols');
  assert.equal(key('kind'), null);
});

test('a job says where it is', () => {
  assert.deepEqual([M.place({ from: 1, to: 2, tuning: {} }), M.place({ tuning: { listen: 3, freq: 4 } }), M.place({ tuning: { freq: 4 } })], [[1, 2], [3], [4]]);
  assert.deepEqual(M.offered([{ id: 'a', powers_antenna: true }, { id: 'b' }]), [{ id: 'b' }]);
});
