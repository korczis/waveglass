// Finding by typing (src/finder.js) over the bands' own scripts. The random runs print their seed;
// FINDER_SEED=<n> repeats one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

await import('../src/bands.js');
await import('../src/finder.js');
const F = globalThis.WaveglassFinder;
const read = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const BANDS = read('server/bands.json').bands;
const cs = read('i18n/cs.json').messages;
const INDEX = F.index(BANDS, (s) => cs[s] || s);
const SEED = Number(process.env.FINDER_SEED) || 1 + (Date.now() % 1e9);
console.log(`finder: seed ${SEED}`);
function dice(seed) {
  let s = (seed % 2147483646) + 1;
  const roll = (n) => { s = (s * 48271) % 2147483647; return s % n; };
  return { roll, pick: (l) => l[roll(l.length)] };
}
const seen = (l) => l.map((x) => [x.kind, x.band && x.band.id, x.kind === 'band' ? '' : x.kind === 'hz' ? x.hz : x.name]);
const MHZ = 1e6;

test('a number that names a channel is that channel first, then a frequency; the band in use comes first', () => {
  const at = (here) => seen(F.find(INDEX, '16', { hz: 16 * MHZ, here }));
  assert.deepEqual(at('marine-vhf')[0], ['channel', 'marine-vhf', '16']);
  assert.deepEqual(at('pmr446')[0], ['channel', 'pmr446', '16']);
  assert.ok(at('').some((x) => x[0] === 'hz'));
  assert.ok(!F.find(INDEX, '16', { hz: 16 * MHZ, reach: [24 * MHZ, 1766 * MHZ] }).some((x) => x.kind === 'hz'), 'the radio cannot be tuned there');
});
test('a number with a decimal point, and one no channel is called, is a frequency first', () => {
  assert.deepEqual(seen(F.find(INDEX, '145,5', { hz: 145.5 * MHZ })).slice(0, 2), [['hz', '2-m-amateur', 145.5 * MHZ], ['channel', '2-m-amateur', 'V40']]);
  assert.deepEqual(seen(F.find(INDEX, '433', { hz: 433 * MHZ }))[0], ['hz', null, 433 * MHZ]);
  assert.equal(F.find(INDEX, '99.1 MHz', { hz: 99.1 * MHZ })[1].band.id, 'fm-broadcast', 'the band that holds it follows');
});
test('a frequency two bands hold is said to be in the one in use', () => {
  const at = (here) => F.find(INDEX, '108', { hz: 108 * MHZ, here }).find((x) => x.kind === 'hz').band.id;
  assert.deepEqual([at('airband'), at('fm-broadcast'), at('')], ['airband', 'fm-broadcast', BANDS.find((b) => F.holds(b, 108 * MHZ)).id]);
});
test('words find by a name, by what a channel is for, across both, in either language and without accents', () => {
  const first = (q, o) => seen(F.find(INDEX, q, o))[0];
  assert.deepEqual(first('emergency'), ['channel', 'airband', 'Emergency']);
  assert.deepEqual(first('marine distress'), ['channel', 'marine-vhf', '16']);
  assert.deepEqual(first('marine 16'), ['channel', 'marine-vhf', '16']);
  assert.deepEqual(first('LETECKE'), ['band', 'airband', '']);
  for (const q of ['wifi', 'wi-fi 2.4', 'Wi-Fi 2.4 GHz']) assert.deepEqual(first(q), ['band', 'wi-fi-2-4-ghz', ''], q);
  assert.deepEqual(first('wi-fi 6'), ['channel', 'wi-fi-2-4-ghz', 'Wi-Fi 6']);
  assert.equal(F.find(INDEX, 'marine').filter((x) => x.kind === 'channel').length, 0, 'a band\'s name is not each of its channels');
  assert.deepEqual(seen(F.find(F.index(BANDS), 'airband'))[0], ['band', 'airband', '']);
  assert.deepEqual(F.find(INDEX, 'zzz'), []);
  assert.deepEqual(F.find(INDEX, ' . '), []);
});
test('every band and channel is found by what it is called, whatever band is in use', () => {
  for (const e of INDEX) {
    const top = F.find(INDEX, e.kind === 'band' ? e.name : `${e.name} ${e.band.label}`, { here: e.band.id });
    assert.ok(top.slice(0, 8).some((x) => x.band === e.band && x.kind === e.kind && x.name === e.name), `${e.band.id} ${e.name}: ${JSON.stringify(seen(top).slice(0, 4))}`);
  }
});
test('one more word never finds more, and the order never depends on that of the bands', () => {
  const words = [...new Set(INDEX.flatMap((e) => [...e.own.words, ...e.label.words]))].filter((w) => !/^[\d.]+$/.test(w));
  for (let r = 0; r < 1500; r++) {
    const { roll, pick } = dice(SEED + r);
    const why = `FINDER_SEED=${SEED + r}`;
    const cut = (w) => w.slice(0, 1 + roll(w.length));
    const [a, b] = [cut(pick(words)), cut(pick(words))];
    const key = (x) => `${x.kind} ${x.band.id} ${x.name} ${x.hz}`;
    const few = F.find(INDEX, `${a} ${b}`).map(key);
    const some = new Set([...F.find(INDEX, a).map(key), ...F.find(INDEX, b).map(key)]);
    for (const x of few) assert.ok(some.has(x), `${why}: "${a} ${b}" finds ${x}`);
    const back = F.index([...BANDS].reverse(), (s) => cs[s] || s);
    if (r < 40) assert.deepEqual(F.find(back, a).map(key).sort(), F.find(INDEX, a).map(key).sort(), why);
  }
});
test('any frequency the radio reaches can be tuned from the field, and is said to be in the band that holds it', () => {
  for (let r = 0; r < 1500; r++) {
    const { roll } = dice(SEED + r);
    const hz = (24000 + roll(1700000)) * 1000 + 500;
    const [top] = F.find(INDEX, (hz / MHZ).toFixed(4), { hz, reach: [24 * MHZ, 1766 * MHZ] });
    assert.deepEqual([top.kind, top.hz, top.band === null || F.holds(top.band, hz)], ['hz', hz, true], `FINDER_SEED=${SEED + r}`);
    if (BANDS.some((b) => F.holds(b, hz))) assert.ok(top.band, `FINDER_SEED=${SEED + r}`);
  }
});
test('the ruler holds every band where it is, in order, and none is too thin to see', () => {
  const r = F.ruler(BANDS);
  assert.deepEqual(r.ticks, [100, 200, 500, 1000, 2000]);
  const marks = [...BANDS].sort((a, b) => a.mhz - b.mhz).map((b) => { const [from, to] = globalThis.WaveglassBands.edges(b); return { from, to, ...F.mark(r, from, to) }; });
  marks.forEach((m, i) => {
    assert.ok(m.width >= 14 && m.start >= 0 && m.start + m.width <= 1000, JSON.stringify(m));
    assert.ok(m.start <= F.place(r, m.from) && m.start + m.width >= F.place(r, m.to), JSON.stringify(m));
    if (i) assert.ok(2 * marks[i - 1].start + marks[i - 1].width <= 2 * m.start + m.width + 1);
  });
  assert.deepEqual([F.place(r, 1), F.place(r, 1e5)], [0, 1000], 'what lies outside stands at its end');
  for (let i = 0; i < 2000; i++) {
    const { roll } = dice(SEED + i);
    const [length, least] = [100 + roll(1000), 1 + roll(60)];
    const a = roll(length); const b = a + roll(length - a);
    const { start, width } = F.fitted(length, least, a, b);
    assert.ok(start >= 0 && start + width <= length && start <= a && start + width >= b && width >= least, `FINDER_SEED=${SEED + i}: ${JSON.stringify([length, least, a, b, start, width])}`);
  }
});
