// The signals in view (src/signals.js): the level of a channel, and its rows in jsdom, kept in place while
// frames come. In a real browser: test/e2e.cjs. Run: node --test test/signals.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { guards } from './guards.mjs';

const { window } = new JSDOM('<span id="count"></span><ul id="list"></ul>');
Object.assign(globalThis, { window, document: window.document });
await import('../src/panels/kit.js');
await import('../src/floor.js');
await import('../src/signals.js');
const { level, heard } = window.WaveglassSignals;

test('the level of a channel is the proven one', () => {
  for (const [[freq, rate, db, from, to, spike], is, line] of guards('Meter', 'level')) assert.equal(level({ freq, rate, bins: db.length, db }, from, to, spike), is, line);
});
test('a sideband is metered by its receiver, against the noise of its own width, as proven', () => {
  const band = { freq: 1e6, listen: 1e6, rate: 2048 * 1000, bins: 2048, floor: -90 };
  for (const [[reading, one, p], is, line] of guards('Meter', 'heard')) {
    const channel = reading ? { bandwidth: reading[0], db: reading[1] } : undefined;
    const said = heard({ ...band, noise: [one], channel }, 10 ** p);
    assert.deepEqual(said && [said.level, Math.round(said.snr * 1e6) / 1e6], is, line);
  }
  for (const [[measured, floor, b], is, line] of guards('Meter', 'noise')) {
    assert.equal(Math.round(globalThis.WaveglassFloor.noise({ ...band, rate: 2048 * 10 ** b, floor, noise: measured === null ? undefined : [measured] }, 1e6) * 1e6) / 1e6, is, line);
  }
  assert.equal(heard({ ...band, channel: { bandwidth: 10000 } }, 10000), null, 'a channel whose level was not read');
});

const PTY = { 10: 'Pop' };
function made() {
  const list = document.createElement('ul');
  document.body.append(list);
  const count = document.createElement('span');
  const w = { list, count, html: '' };
  const { paint } = window.WaveglassSignals({ list, tally: (all) => { count.textContent = String(all.length); }, line: ({ hz }) => (hz === LINE.hz ? { words: 'interference', why: 'an even row' } : null), empty: 'Nothing here.', reading: 'Reading…', page: (hz) => (w.html && `<a href="${hz}">${w.html}</a>`), genre: (n) => PTY[n], name: (hz) => (hz === 99.1e6 ? 'SIM FM 3' : '') });
  w.paint = (all, dial = 0, settled = true) => paint(all.map((s) => ({ level: 25, live: true, station: null, ...s })), dial, settled);
  w.rows = () => [...list.children].map((li) => ['first', 'second', 'level'].map((k) => li.querySelector(`[data-${k}]`).textContent));
  return w;
}
const LINE = { hz: 97.8e6 };
const [LOW, NAMED, HIGH] = [{ hz: 97.7e6 }, { hz: 99.1e6, station: { pty: 10, rt: 'Hello' } }, { hz: 101.5e6 }];

test('a row says the name first, then the frequency, the genre and the text', () => {
  const w = made();
  w.paint([LOW, NAMED], NAMED.hz);
  assert.deepEqual(w.rows(), [['97.700', '', '+25 dB'], ['SIM FM 3', '99.100 MHz · Pop · Hello', '+25 dB']]);
  const [low, named] = w.list.querySelectorAll('button');
  assert.deepEqual([low.getAttribute('aria-pressed'), named.getAttribute('aria-pressed'), low.title, named.title, named.dataset.listen], ['false', 'true', '', 'Hello', '99100000']);
  assert.equal(w.count.textContent, '2');
  assert.deepEqual([...w.list.querySelectorAll('[data-bar]')].map((b) => b.style.width), ['50%', '50%']);
});
test('a line that looks like interference says so, and why', () => {
  const w = made();
  w.paint([LOW, LINE]);
  assert.deepEqual([w.rows()[1][1], [...w.list.querySelectorAll('button')].map((b) => b.title)], ['interference', ['', 'an even row']]);
});
test('a row keeps its element, a new one takes its place by frequency, and one that is gone goes', () => {
  const w = made();
  w.paint([NAMED]);
  const li = w.list.firstChild;
  w.html = 'page';
  w.paint([LOW, { ...NAMED, level: 80, live: false }, HIGH]);
  assert.equal(w.list.children[1], li);
  assert.deepEqual(w.rows().map((r) => r[0]), ['97.700', 'SIM FM 3', '101.500']);
  assert.deepEqual([li.querySelector('[data-bar]').style.width, li.querySelector('button').classList.contains('opacity-60'), li.querySelector('a').textContent], ['100%', true, 'page']);
  const link = li.querySelector('a');
  w.paint([NAMED]);
  assert.deepEqual([w.list.children.length, w.list.firstChild, li.querySelector('a')], [1, li, link], 'what did not change is not written again');
});
test('an empty band says so, and one not read yet says that', () => {
  const w = made();
  w.paint([], 0, false);
  assert.equal(w.list.textContent, 'Reading…');
  w.paint([]);
  assert.equal(w.list.textContent, 'Nothing here.');
  w.paint([LOW]);
  assert.deepEqual(w.rows().map((r) => r[0]), ['97.700']);
});
test('a list somebody reaches into holds still: its rows change their text, none comes or goes', () => {
  const w = made();
  w.paint([LOW, NAMED]);
  w.list.dispatchEvent(new window.Event('pointermove'));
  w.paint([HIGH, { ...NAMED, level: 30 }]);
  assert.deepEqual(w.rows().map((r) => [r[0], r[2]]), [['97.700', '+25 dB'], ['SIM FM 3', '+30 dB']]);
  w.paint([HIGH]);
  assert.equal(w.rows().length, 2);
  w.list.dispatchEvent(new window.Event('pointerleave'));
  w.paint([HIGH]);
  assert.deepEqual(w.rows().map((r) => r[0]), ['101.500']);
});
