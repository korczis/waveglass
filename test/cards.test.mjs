// The cards beside the dial (src/cards/) in jsdom: what each says in every state a band can be in. The
// channel each speaks of answers the cases of proofs/Waveglass/Cards.lean. The same cards in a real
// browser: test/e2e.cjs. Run: node --test test/cards.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { cases } from './lean-cases.mjs';

const { window } = new JSDOM('<main></main>');
Object.assign(globalThis, { window, document: window.document });
await import('../src/panels/kit.js');
for (const kind of ['channel', 'station', 'traffic']) await import(`../src/cards/${kind}.js`);
const { WaveglassCards: cards, WaveglassPanelKit: kit } = window;

const NOW = 1.7667e12;
const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
// What the page answers about lines that look like interference (src/interference.js): of an even row at
// BARE Hz, perhaps one at PERHAPS Hz, and nothing about any other.
const [BARE, PERHAPS] = [7e6, 8e6];
let standing = 0; // how many lines the page counts
const LINES = {
  lineAt: ({ hz }) => (hz === BARE ? { coarse: false } : hz === PERHAPS ? { coarse: true } : null),
  lineWords: (n) => (n.coarse ? 'cannot tell' : 'interference'), lineBrief: (n) => (n.coarse ? 'perhaps one of a row' : 'one of a row'), lineWhy: (n) => (n.coarse ? 'too coarse' : 'an even row'),
  split: (all) => ({ air: all.filter((x) => x.hz !== BARE), lines: all.filter((x) => x.hz === BARE) }),
  lineCount: () => standing,
};
function open(kind) {
  const root = document.createElement('div');
  document.querySelector('main').replaceChildren(root);
  const heard = [];
  const card = cards[kind].make({ root, say, word: (w) => w.toUpperCase(), genre: (n) => (n ? `genre ${n}` : ''), tones: { green: 'lit', gray: 'dim', yellow: 'odd' }, ...LINES, listen: (hz) => heard.push(hz) });
  return { root, heard, paint: (view) => card.paint({ now: NOW, ...view }), text: (part) => kit.part(root, part).textContent,
    at: (id) => root.querySelector(`#${id}`), hidden: (id) => root.querySelector(`#${id}`).classList.contains('hidden'), facts: () => [...root.querySelectorAll('dd')].map((x) => x.textContent) };
}

test('channel: the one on the dial, whether somebody speaks, and who spoke last', () => {
  for (const [list, is] of cases('Cards', 'nearest')) {
    const one = cards.channel.nearest(list.map(([hz, planned]) => ({ hz, planned })), 1000, 100);
    assert.deepEqual(one ? [one.hz, one.planned] : null, is, JSON.stringify(list));
  }
  const { root, heard, paint, text, facts } = open('channel');
  const button = root.querySelector('button');
  const band = { width: 12500, parts: [{ from: 446, to: 446.2, name: 'pmr' }] };
  const c = (more) => ({ hz: 446.1e6, planned: true, name: 'five', about: 'calling', duty: 0.256, open: false, last: null, ...more });
  paint({ band, channels: [], log: [], dial: 100e6 });
  assert.deepEqual([text('name'), text('about'), text('state'), text('who'), text('when'), button.disabled, facts()], ['No channel of the plan', '', 'quiet', 'nobody yet', '', true, ['–', '–']]);
  button.disabled = false;
  button.click();
  assert.deepEqual(heard, [], 'nobody spoke: the dial stays');
  paint({ band, channels: [c({ open: true })], log: [{ hz: 446.1e6, name: 'five', from: NOW, to: null }], dial: 446.1e6 });
  assert.deepEqual([text('name'), text('about'), text('state'), text('who'), text('when'), facts()], ['FIVE', 'CALLING', 'on air', 'FIVE · 446.100', 'on air', ['26 %', 'now']]);
  assert.match(kit.part(root, 'state').className, / lit$/);
  button.click();
  assert.deepEqual(heard, [446.1e6]);
  paint({ band, channels: [c({ name: '', about: '', last: NOW - 12000 })], log: [{ hz: 446e6, name: '', from: NOW - 9000, to: NOW - 5000 }], dial: 446.1e6 });
  assert.deepEqual([text('name'), text('about'), text('who'), text('when'), facts()[1]], ['No channel of the plan', 'PMR', '446.000', '5.0 s ago', '12 s ago']);
  assert.match(kit.part(root, 'state').className, / dim$/);
  paint({ band, channels: [c()], log: [], dial: 446.1e6 });
  assert.equal(facts()[1], '–', 'never heard');
});

test('channel: a line that looks like interference is nobody on the air, nor who spoke last', () => {
  const { root, paint, text, facts } = open('channel');
  const band = { width: 12500, parts: [] };
  const at = (hz) => ({ band, dial: hz, line: LINES.lineAt({ hz }), channels: [{ hz, name: 'x', about: 'y', duty: 1, open: true }], log: [{ hz: BARE, name: '', from: NOW, to: null }] });
  paint(at(BARE));
  assert.deepEqual([text('state'), text('about'), kit.part(root, 'about').title, text('who'), facts()[1]], ['interference?', 'one of a row', 'an even row', 'nobody yet', 'now']);
  assert.match(kit.part(root, 'state').className, / odd$/);
  paint(at(PERHAPS));
  assert.deepEqual([text('state'), text('about'), kit.part(root, 'about').title], ['on air', 'perhaps one of a row', 'too coarse']);
  paint(at(5e6));
  assert.deepEqual([text('state'), text('about'), kit.part(root, 'about').title, root.querySelectorAll('[data-line]').length], ['on air', 'Y', '', 0]);
});

test('station: known from the server, from the receiver, or not at all', () => {
  const { root, paint, at, hidden, facts } = open('station');
  const quality = at('quality-row');
  const told = () => ['ps', 'unnamed', 'pty', 'pi', 'rt'].map((k) => at(`rds-${k}`).textContent);
  paint({});
  assert.deepEqual([hidden('rds-row'), hidden('rds-empty'), hidden('quality-row'), hidden('stereo-badge')], [true, false, true, true]);
  paint({ playing: true });
  assert.deepEqual([hidden('rds-row'), hidden('rds-empty'), hidden('rds-pty'), told()], [false, true, true, ['', 'No RDS name yet', '', '', '']]);
  assert.deepEqual([quality.classList.contains('invisible'), hidden('quality-row')], [true, false], 'the readings keep their place');
  paint({ station: { pi: 'C0DE', pty: 10, rt: 'Before' }, channel: {} });
  assert.deepEqual(told(), ['', 'Station C0DE, no name yet', 'genre 10', 'PI C0DE', 'Before']);
  const q = { snr: '40 dB', cut: '15 kHz', pilot: '9 %', rds: '99 %', stereo: 'stereo', on: true };
  paint({ name: 'Vltava', station: { pi: 'C0DE', pty: 10, rt: 'Before' }, channel: { rds: { pi: 'AB12', pty: 3, rt: 'Now' } }, quality: q });
  assert.deepEqual([told(), facts(), at('stereo-badge').textContent], [['Vltava', '', 'genre 3', 'PI AB12', 'Now'], ['40 dB', '15 kHz', '9 %', '99 %'], 'stereo']);
  assert.match(at('stereo-badge').className, / lit$/);
  assert.equal(quality.classList.contains('invisible'), false);
  paint({ name: 'Vltava', channel: { rds: null }, quality: { ...q, stereo: 'mono', on: false } });
  assert.match(at('stereo-badge').className, / dim$/);
  assert.equal(root.children.length, 3);
  paint({ line: { coarse: false } });
  assert.deepEqual([hidden('rds-row'), at('rds-rt').textContent, at('rds-rt').title, at('rds-rt').classList.contains('lg:line-clamp-1')], [false, 'an even row', 'an even row', false]);
});

test('traffic: how many now, who most, and how much of the band', () => {
  for (const [list, is] of cases('Cards', 'busiest')) {
    const one = cards.traffic.busiest(list.map(([duty, snr]) => ({ duty, snr })));
    assert.deepEqual(one ? [one.duty, one.snr] : null, is, JSON.stringify(list));
  }
  const { root, heard, paint, text, facts } = open('traffic');
  const button = root.querySelector('button');
  paint({ channels: [{ hz: 1, duty: 0, snr: 3 }], log: [], pulse: [] });
  assert.deepEqual([text('count'), text('who'), text('duty'), button.disabled, facts()], ['0', 'nobody yet', '', true, ['0', '–', '–', '–']]);
  button.disabled = false;
  button.click();
  assert.deepEqual(heard, []);
  const call = (from, to, snr) => ({ hz: 2e6, from, to, snr });
  paint({ channels: [{ hz: 1e6, name: 'a', duty: 0.2, snr: 3, open: true }, { hz: 2e6, name: 'b', duty: 0.756, snr: 3 }], pulse: [0.5, 0.123],
    log: [call(NOW - 1000, null, 9), call(NOW - 59999, NOW, 30.4), call(NOW - 60000, NOW, 12)] });
  assert.deepEqual([text('count'), text('who'), text('duty'), facts()], ['1', 'B · 2.000', '76 %', ['2', 'now', '+30 dB', '12 %']]);
  button.click();
  assert.deepEqual(heard, [2e6]);
  paint({ channels: [{ hz: 2e6, name: '', duty: 1, snr: 3 }], pulse: [], log: [call(NOW - 9000, NOW - 5000, 9)] });
  assert.deepEqual([text('who'), facts()[1]], ['2.000', '5.0 s ago']);
  assert.equal(text('label'), 'on air now');
  standing = 3; // the list folds them into one entry: the lines are counted, not the entries
  paint({ channels: [{ hz: BARE, name: '', duty: 1, snr: 9, open: true }, { hz: 2e6, name: '', duty: 0.1, snr: 3, open: true }], pulse: [], log: [{ ...call(NOW, null, 40), hz: BARE }] });
  assert.deepEqual([text('count'), text('label'), text('who'), facts()[0]], ['1', 'on air now; 3 more look like interference', '2.000', '0'], 'no line is counted, nor the busiest');
});
