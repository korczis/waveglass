// The pages of the knowledge base (scripts/knowledge.mjs): its texts, its quantities, where the radio opens a
// signal, and what a record's page says. Run: node --test test/knowledge.test.mjs
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { KNOWLEDGE, loadKnowledge, onTheAir, pairs, quantity, references, texts } from '../scripts/knowledge.mjs';
import { ROOT, load, routes } from '../scripts/routes.mjs';

const k = loadKnowledge(ROOT);
const d = load(ROOT);
const r = routes(ROOT, d);
const e = (key) => r.byKey.get(key);

test('a tree without a knowledge base has none', () => {
  assert.deepEqual(loadKnowledge(tmpdir()), { sources: {}, vocabulary: {}, laws: {}, records: [] });
  assert.equal(KNOWLEDGE[0].about({ knowledge: loadKnowledge(tmpdir()) }), '');
});

test('a text has one translation, and a reference is left as it is', () => {
  assert.deepEqual(pairs([{ en: 'a  b', cs: 'á' }, { x: { en: 'c', cs: 'č' } }, null, 1]), { 'a b': 'á', c: 'č' });
  assert.throws(() => pairs([{ en: 'a', cs: 'á' }, { en: 'a', cs: 'â' }]), /said as "á" and as "â"/);
  const [s] = Object.values(k.sources);
  assert.equal(texts(k)[s.title], s.title);
  assert.equal(texts(k)[k.records[0].name.en], k.records[0].name.cs);
});

test('the radio is told what is on the air where', () => {
  const { places, names, uses, modulations } = onTheAir(k);
  assert.deepEqual([uses['dab-plus'], modulations.ofdm], [['ofdm', 'pi4-dqpsk'], 'OFDM']);
  assert.ok(Object.values(uses).flat().every((id) => modulations[id]), 'every modulation in use has a short name');
  assert.ok(places.some(([from, , id]) => from === 161975000 && id === 'ais'));
  assert.ok(places.every(([from, to, id]) => from <= to && names[id].en && names[id].cs));
});

test('a quantity reads the same in every language', () => {
  const got = [[270833.333, 'bit/s'], [[87.5e6, 108e6], 'Hz'], [{ one_of: [56, 112] }, 'bit'], [2, ''], [0.5, 'Hz'], ['0x7E', ''], [true, ''], [false, '']].map((x) => quantity(...x));
  assert.deepEqual(got, ['270.833333 kbit/s', '87.5–108 MHz', '56 / 112 bit', '2', '0.5 Hz', '0x7E', 'yes', 'no']);
});

test('the radio opens a signal where it is on the air', () => {
  assert.match(e('signal:ais').app, /^app\/\?f=161\.975&m=nfm$/);
  assert.match(e('signal:airband-voice').app, /&m=am$/);
  assert.match(e('signal:fm-broadcast').app, /&m=wfm$/);
  assert.equal(e('signal:dcf77').app, null, 'under a megahertz there is no radio for it');
  assert.equal(e('modulation:gmsk').app, null);
  const open = (f, modulation) => KNOWLEDGE[1].app({ frequencies: [{ from: f, to: f }], modulation }, d);
  assert.match(open(3e9, ['am-dsb']), /&m=am$/);
  assert.match(open(3e9), /&m=nfm$/);
  assert.equal(KNOWLEDGE[1].app({}, d), null);
});

test('every record is reached from its family, its modulation and its sources, and back', () => {
  for (const x of k.records.filter((x) => x.depth > 0)) {
    const page = e(`${x.kind}:${x.id}`);
    for (const s of references(x)) assert.ok(e(`source:${s}`).relations[x.kind].includes(x.id), `${s} knows ${x.id}`);
    for (const m of x.modulation || []) assert.ok(e(`modulation:${m}`).relations.signal.includes(x.id), `${m} knows ${x.id}`);
    if (x.depth > 1) assert.ok(e(`${x.kind}:${x.parent}`).relations[x.kind].includes(x.id), `${x.parent} knows ${x.id}`);
    assert.equal(page.breadcrumbs.length, x.depth + 2);
  }
  assert.ok(e('law:bit-rate').relations.signal.length > 0);
});
