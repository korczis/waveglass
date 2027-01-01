// The landing's script (src/landing.js) in jsdom: the live band over the demo's own simulator, the matrix from
// its data, and the address that carries both. The same in a real browser: test/landing.cjs.
// Run: node --test test/landing.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guards } from './guards.mjs';
import { STATIONS, open, row } from './landing-page.mjs';
import { ON_WIDE, restShown, shown } from '../scripts/landing.mjs';

function made({ t, ...page }) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const w = open(page);
  w.frames = () => { const n = w.drawn.length; t.mock.timers.tick(121); return w.drawn.length - n; };
  return w;
}

test('a level, a colour, what the peaks are looked for in and the counts: the proven cases', (t) => {
  const { landing: { colour, sample, held } } = made({ t });
  for (const [args, is, why] of guards('Landing', 'sample')) assert.equal(sample(...args), is, why);
  for (const [[d, was, now], is, why] of guards('Landing', 'held')) { assert.equal(d, 6); assert.equal(Math.round(held(was / 10, now / 10) * 10), is, why); }
  const PALETTE = [[11, 16, 32], [30, 58, 138], [42, 120, 214], [27, 175, 122], [235, 104, 52], [255, 255, 255]];
  for (const [[n, v], [i, part], why] of guards('Landing', 'shade')) {
    assert.equal(n, PALETTE.length);
    assert.deepEqual(colour(v / 1000), PALETTE[i].map((c, k) => Math.round(c + ((PALETTE[i + 1][k] - c) * part) / 1000)), why);
  }
  assert.deepEqual(colour(-1), PALETTE[0]);
  // a strength at which red, green or blue goes from a to b
  for (const [[a, b, part], is, why] of guards('Landing', 'mix')) {
    const i = PALETTE.findIndex((c, k) => PALETTE[k + 1] && c.some((x, j) => x === a && PALETTE[k + 1][j] === b));
    const j = PALETTE[i].findIndex((x, k) => x === a && PALETTE[i + 1][k] === b);
    assert.equal(colour((i + part / 1000) / 5)[j], is, why);
  }
  for (const [[cells], [yes, na, gap], why] of guards('Landing', 'counts')) {
    const data = { columns: ['c0'], labels: { c0: 'x' }, rows: cells.map((c, i) => row(String(i), ['yes', 'na', 'gap'][c])) };
    assert.equal(made({ t, data }).$('matrix-summary').textContent, `${cells.length} of ${cells.length} features shown · ${yes} cells hold, ${na} do not apply, ${gap} gaps`, why);
  }
});
test('the band runs while it is seen, and stops for the button, a hidden page and a scroll away', (t) => {
  const w = made({ t });
  assert.deepEqual([w.frames(), w.frames()], [1, 1]);
  w.$('live-pause').click();
  assert.deepEqual([w.frames(), w.$('live-pause').getAttribute('aria-pressed')], [0, 'true']);
  w.$('live-pause').click();
  assert.deepEqual([w.frames(), w.$('live-pause').getAttribute('aria-pressed')], [1, 'false']);
  for (const seen of [false, true]) { w.tell('near', w.$('live'), { isIntersecting: seen }); assert.equal(w.frames(), Number(seen)); }
  for (const hidden of [true, false]) { w.hidden = hidden; w.fire(document, 'visibilitychange'); assert.equal(w.frames(), Number(!hidden)); }
  w.tell('size', w.$('live-spectrum'));
  assert.equal(w.sized.chart, 1);
});
test('the strongest stations are marked once each, and a click on one opens it in the radio', (t) => {
  const w = made({ t });
  const { xAxis } = w.drawn.at(-1);
  assert.deepEqual([xAxis.min, xAxis.max, xAxis.axisLabel.formatter(98)], [94, 102, '98.0']);
  const marks = w.marks();
  assert.ok(marks.length > 1);
  assert.equal(new Set(marks.map((m) => m.mhz)).size, marks.length);
  for (const m of marks) assert.ok(Math.abs(m.value[0] - m.mhz) < 0.15);
  assert.equal(w.drawn.at(-1).series[1].label.formatter({ data: marks[0] }), `${marks[0].mhz} MHz`);
  w.on.click({ data: [98, -40] });
  w.on.click({});
  assert.equal(w.location.href, '');
  w.on.click({ data: marks[0] });
  assert.match(w.location.href, new RegExp(`^app/\\?f=98\\.000&m=wfm&listen=${marks[0].mhz}$`));
});
test('another centre is drawn at once, names its stations and stands in the address', (t) => {
  const w = made({ t, hash: '#live?show=all' });
  w.$('live-centre').value = '104.5';
  w.fire(w.$('live-centre'), 'input');
  assert.deepEqual([w.$('live-out').textContent, w.location.hash, w.drawn.at(-1).xAxis.min], ['104.5', '#live?show=all&f=104.5', 100.5]);
  const near = STATIONS.filter((s) => Math.abs(s.mhz - 104.5) < 3.9);
  assert.deepEqual([...w.$('live-stations').children].map((li) => li.textContent), near.map((s) => `${s.mhz} MHz${s.rds ? ` · ${s.rds.ps.trim()}` : ''}`));
  assert.equal(w.graph.tools.root, './');
});
test('the address opens the view it carries; what it cannot mean is passed over', (t) => {
  const w = made({ t, hash: '#matrix?f=101.2&show=gap&max=matrix-none' });
  assert.deepEqual([w.$('live-centre').value, w.$('matrix-filter').value, w.$('matrix-body').children.length], ['101.2', 'gap', 1]);
  const odd = made({ t, hash: '#?f=7&show=yes&max=live-out' });
  assert.deepEqual([odd.$('live-centre').value, odd.$('matrix-filter').value, document.querySelectorAll('.viz-max').length], ['98', 'all', 0]);
  const big = made({ t, hash: '#?max=live' });
  assert.ok(big.$('live').classList.contains('viz-max'));
  const there = made({ t, hash: '#topology?max=live' });
  there.fire(document, 'keydown', { key: 'Escape' });
  assert.equal(there.location.hash, '#topology', 'the section stays');
});
test('a frame fills the screen by its button, and Escape or the button restores it', (t) => {
  const w = made({ t });
  const [live, topology] = document.querySelectorAll('[data-max]');
  const key = (k) => w.fire(document, 'keydown', { key: k });
  key('Escape');
  live.click();
  assert.deepEqual([w.location.hash, document.body.classList.contains('overflow-hidden'), w.sized], ['#?max=live', true, { chart: 1, graph: 0 }]);
  key('a');
  assert.ok(w.$('live').classList.contains('viz-max'));
  key('Escape');
  assert.deepEqual([w.location.hash, w.$('live').classList.contains('viz-max'), document.activeElement], ['', false, live]);
  topology.click();
  topology.click();
  assert.equal(w.sized.graph, 2);
  assert.equal(document.querySelectorAll('.viz-max').length, 0);
});
test('the matrix: each cell with its evidence, its reason or its gap, whatever its words hold; its filter in the address', (t) => {
  const w = made({ t });
  const cells = [...w.$('matrix-body').querySelectorAll('td')];
  assert.deepEqual(cells.map((c) => [c.dataset.state, c.firstChild.getAttribute('href'), c.firstChild.title]).slice(2), [['yes', '/a?x&y', 'src/a.js: it "runs"'],
    ['na', '/records/some', 'not applicable: no server'], ['gap', '/records/gap', 'no evidence yet: a gap the baseline tolerates'], ['na', '/records/gap', 'not applicable: no server']]);
  assert.deepEqual([cells[0].textContent, [...w.$('matrix-head').querySelectorAll('th')].map((h) => h.textContent)], ['yes: The <all>, Tests', ['Feature', 'Tests', 'API & MCP']]);
  const pick = (v) => { w.$('matrix-filter').value = v; w.fire(w.$('matrix-filter'), 'change'); return [[...w.$('matrix-body').querySelectorAll('th')].map((h) => h.textContent), w.location.hash]; };
  assert.deepEqual([pick('na'), pick('gap'), pick('all')], [[['The <some>', 'The <gap>'], '#?show=na'], [['The <gap>'], '#?show=gap'], [['The <all>', 'The <some>', 'The <gap>'], '']]);
});
test('the band is painted again in the colours of the other theme, and stands still for who asked for less motion', (t) => {
  const w = made({ t, reduce: true });
  assert.equal(w.drawn.length, 41, 'the waterfall is filled at once');
  assert.equal(w.frames(), 0);
  document.documentElement.classList.add('dark');
  w.fire(document, 'dark-mode');
  const colours = () => w.drawn.at(-1).series.map((s) => (s.lineStyle || s.itemStyle).color);
  assert.deepEqual(colours(), ['#3987e5', '#d95926']);
  assert.deepEqual(w.drawn[0].series.map((s) => (s.lineStyle || s.itemStyle).color), ['#2a78d6', '#eb6834']);
});

test('a long list shows its first members on each width, and the link to all of them where some are hidden', () => {
  const seen = (count, wide) => { const c = Array.from({ length: count }, (_, i) => shown(i, wide)); return [c.filter((x) => x === '').length, c.filter((x) => x !== 'hidden').length, restShown(count, wide)]; };
  for (const wide of Object.values(ON_WIDE)) {
    assert.deepEqual(seen(6, wide), [6, 6, null]); // the members on a phone, on a wide screen, and where the link stands
    assert.deepEqual(seen(7, wide), [6, 7, 'md:hidden']);
    assert.deepEqual(seen(wide, wide), [6, wide, 'md:hidden']);
    assert.deepEqual(seen(wide + 1, wide), [6, wide, '']);
  }
});
