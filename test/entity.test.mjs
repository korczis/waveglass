// What a page of the site mounts (src/entity.js) in jsdom: its charts, its table, the search, the address, the
// notice of a newer build, and the figures of the guides over the repository's own facts and the protocol host
// it ships. The same in a real browser: test/entities.cjs. Run: node --test test/entity.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FM, GAIN, INDEX, PROTOCOLS, WAVE, open, settle } from './entity-page.mjs';
import { guards } from './guards.mjs';

const near = (a, b, by, why) => assert.ok(Math.abs(a - b) <= by, `${why}: ${a} is not ${b}`);
const TABLE = [['Vltava', '99.1', ''], ['alfa', '88.5', '3'], ['Beta', '107', '2']];
const BARS = { categories: ['a', 'b'], series: [{ name: 's', values: [1, 2] }], hrefs: ['/a/', null], highlight: 1, yName: 'kHz', log: true };

test('where fields lie in a row, which gap is damaged, a bin\'s frequency and the filter for a rate: the proven cases', () => {
  const { spansOf, gapOf, binOf, filterOf } = open().page.models;
  for (const [[, widths], is, why] of guards('Models', 'fields')) assert.deepEqual(spansOf(widths), is, why);
  for (const [args, is, why] of guards('Models', 'gap')) assert.equal(gapOf(...args), is, why);
  for (const [args, is, why] of guards('Models', 'bin')) assert.equal(binOf(...args), is, why);
  for (const [args, is, why] of guards('Models', 'filter')) assert.equal(filterOf(...args), is, why);
});
test('the transform is the sum it stands for', () => {
  const { fft } = open().page.models;
  for (const n of [1, 2, 8, 32]) {
    const [re, im] = [1, 2].map((k) => Array.from({ length: n }, (_, i) => Math.sin(i * i * k + k)));
    const [a, b] = [re.slice(), im.slice()];
    fft(a, b);
    for (let k = 0; k < n; k += 1) {
      let [x, y] = [0, 0];
      for (let i = 0; i < n; i += 1) { const t = (-2 * Math.PI * k * i) / n; x += re[i] * Math.cos(t) - im[i] * Math.sin(t); y += re[i] * Math.sin(t) + im[i] * Math.cos(t); }
      near(a[k], x, 1e-9, `re ${k} of ${n}`);
      near(b[k], y, 1e-9, `im ${k} of ${n}`);
    }
  }
});

test('a chart: its bars from the page\'s data in the theme\'s colours, and a click opens what a bar stands for', () => {
  const w = open({ charts: { one: BARS, two: { categories: ['a'], stack: true, series: [{ name: 'x', values: [1], slot: 3 }, { name: 'y', values: [2] }] } } });
  const [one, two] = w.charts;
  assert.deepEqual([one.box.textContent, one.theme, one.how], ['', 'light', { renderer: 'canvas' }]);
  const [option, more] = one.drawn[0];
  assert.deepEqual([option.yAxis.type, option.legend.show, option.series[0].data, option.animation, option.aria.label.description, more], ['log', false, [1, { value: 2, itemStyle: { color: '#eb6834' } }], true, 'The bars', { notMerge: true }]);
  const stacked = two.drawn[0][0];
  assert.deepEqual([stacked.yAxis.type, stacked.legend.top, stacked.series.map((s) => [s.stack, s.itemStyle.color])], ['value', 0, [['all', '#eda100'], ['all', '#eb6834']]]);
  two.on.click({ dataIndex: 0 });
  one.on.click({ dataIndex: 1 });
  assert.equal(w.location.href, '');
  one.on.click({ dataIndex: 0 });
  assert.equal(w.location.href, '/a/');
  w.tell('size', one.box);
  assert.equal(one.resized, 1);
  document.documentElement.classList.add('dark');
  w.fire(document, 'dark-mode');
  assert.deepEqual([w.charts.length, w.option(1).series[0].itemStyle.color], [2, '#c98500']);
  assert.equal(open({ charts: { one: BARS }, reduce: true }).option().animation, false);
});
test('a table is filtered over every cell and sorted by any column, numbers as numbers, both in the address', () => {
  const w = open({ table: TABLE });
  const rows = () => [...w.$('t').tBodies[0].rows].filter((r) => !r.hidden).map((r) => r.cells[0].textContent);
  const count = () => document.querySelector('[data-table-count]').textContent;
  const type = (text) => { const el = document.querySelector('[data-table-search]'); el.value = text; w.fire(el, 'input'); return rows(); };
  assert.deepEqual([type(' BETA '), count(), w.asked().get('q')], [['Beta'], '1 of 3 shown', ' BETA ']);
  assert.deepEqual([type(''), count(), w.location.hash], [['Vltava', 'alfa', 'Beta'], '3 of 3 shown', '']);
  const sort = (i) => { document.querySelector(`[data-sort="${i}"]`).click(); return [rows(), w.asked().get('sort'), [...document.querySelectorAll('th')].map((h) => h.getAttribute('aria-sort'))[i]]; };
  assert.deepEqual(sort(1), [['alfa', 'Vltava', 'Beta'], 't.1.asc', 'ascending']);
  assert.deepEqual(sort(1), [['Beta', 'Vltava', 'alfa'], 't.1.desc', 'descending']);
  assert.deepEqual(sort(0)[0], ['alfa', 'Beta', 'Vltava']);
  assert.deepEqual(sort(2)[0], ['Vltava', 'Beta', 'alfa'], 'a column with an empty cell is text');
  assert.deepEqual([...document.querySelectorAll('th')].map((h) => h.getAttribute('aria-sort')), ['none', 'none', 'ascending']);
});
test('a table of a few rows has no filter, and is sorted all the same, by a hand and by the address', () => {
  const w = open({ table: TABLE, few: true, hash: '#?q=beta&sort=t.0.desc' });
  const rows = () => [...w.$('t').tBodies[0].rows].filter((r) => !r.hidden).map((r) => r.cells[0].textContent);
  assert.deepEqual([rows(), document.querySelector('[data-table-search]')], [['Vltava', 'Beta', 'alfa'], null]);
  document.querySelector('[data-sort="1"]').click();
  assert.deepEqual([rows(), w.asked().get('sort')], [['alfa', 'Vltava', 'Beta'], 't.1.asc']);
});
test('the address opens the view it carries', () => {
  const w = open({ table: TABLE, charts: { one: BARS }, hash: '#?q=a&sort=t.1.desc&max=one-frame' });
  assert.deepEqual([...w.$('t').tBodies[0].rows].map((r) => r.cells[0].textContent), ['Beta', 'Vltava', 'alfa']);
  assert.equal(document.querySelector('[data-table-search]').value, 'a');
  assert.ok(w.$('one-frame').classList.contains('viz-max'));
  const up = open({ table: TABLE, hash: '#?sort=t.1.asc' });
  assert.equal(up.$('t').tBodies[0].rows[0].cells[0].textContent, 'alfa');
});
test('of two tables each has a search of its own, in the address under its own name', () => {
  const w = open({ table: TABLE, second: TABLE, hash: '#?q-u=beta' });
  const rows = (id) => [...w.$(id).tBodies[0].rows].filter((r) => !r.hidden).map((r) => r.cells[0].textContent);
  const search = (id) => document.querySelector(`[data-table-search="${id}"]`);
  assert.deepEqual([rows('t').length, rows('u'), search('t').value, search('u').value], [3, ['Beta'], '', 'beta']);
  search('t').value = 'alfa';
  w.fire(search('t'), 'input');
  assert.deepEqual([rows('t'), rows('u'), w.asked().get('q'), w.asked().get('q-u')], [['alfa'], ['Beta'], 'alfa', 'beta']);
});
test('an address older than the page, with a column, a table or a frame that is gone, still opens it', () => {
  for (const hash of ['#?sort=t.9.asc', '#?sort=entity-search.0.asc', '#?sort=gone.0.asc', '#?sort=what', '#?max=entity-search', '#?max=gone', '#?q=x']) {
    const w = open({ table: hash.includes('q=') ? [] : TABLE, charts: { one: BARS }, hash });
    assert.ok(w.page && w.page.ready, hash);
    assert.equal(document.querySelectorAll('.viz-max').length, 0, hash);
  }
});
test('a frame fills the screen by its button, and Escape or the button restores it', () => {
  const w = open({ charts: { one: BARS }, figures: ['dag'] });
  const button = document.querySelector('[data-max="dag-frame"]');
  button.click();
  assert.deepEqual([w.asked().get('max'), w.$('dag-frame').className, document.body.className, w.charts[0].resized, w.resized], ['dag-frame', 'viz-max overflow-auto', 'overflow-hidden', 1, 1]);
  w.fire(document, 'keydown', { key: 'a' });
  w.fire(document, 'keydown', { key: 'Escape' });
  assert.deepEqual([w.location.hash, w.$('dag-frame').className, document.body.className, document.activeElement], ['', '', '', button]);
  const other = document.querySelector('[data-max="one-frame"]');
  other.click();
  other.click();
  assert.deepEqual([w.$('one-frame').className, w.resized], ['', 2]);
});

test('the search finds a page by its title, kind and words, eight at most, and is one request', async () => {
  const w = open();
  const list = w.$('entity-search-results');
  assert.equal((await w.page.find('GUIDE')).length, 8);
  assert.equal(list.querySelector('a').getAttribute('href'), '../guides/0/');
  assert.equal(list.querySelector('a span').textContent, INDEX[0].t);
  assert.deepEqual((await w.page.find('page <3>')).map((x) => x.p), ['guides/3/']);
  await w.page.find('zzz');
  assert.deepEqual([list.textContent, list.classList.contains('hidden')], ['Nothing matches', false]);
  await w.page.find(' ');
  assert.deepEqual([list.textContent, list.classList.contains('hidden'), w.fetched], ['Type to search', true, ['../search.json']]);
  await w.page.find('odd');
  w.fire(document, 'keydown', { key: 'Escape' });
  assert.equal(list.classList.contains('hidden'), true);
  const cs = open({ lang: 'cs' });
  await cs.page.find('x');
  assert.deepEqual(cs.fetched, ['../cs/search.json']);
});
test('what is typed while the index loads: the last of it is answered last, whichever answer comes first', async () => {
  const w = open();
  const gates = [];
  const type = (text) => { w.hold = new Promise((r) => { gates.push(r); }); w.$('entity-search').value = text; w.fire(w.$('entity-search'), 'input'); };
  type('zzz');
  type('page <3>');
  for (const open_ of gates.reverse()) { open_(); await settle(); }
  assert.match(w.$('entity-search-results').textContent, /^Page <3>/);
});
test('an index that does not load is asked for again', async () => {
  const w = open();
  w.broken = 'search.json';
  await assert.rejects(w.page.find('odd'), /did not load/);
  w.broken = '';
  assert.equal((await w.page.find('odd')).length, 6);
});
test('a newer build is told when the page is looked at again; an answer that is no revision tells nothing', async () => {
  const w = open();
  const look = async (served) => { w.served['revision.txt'] = served; w.fire(document, 'visibilitychange'); await settle(); return !w.$('entity-newer').classList.contains('hidden'); };
  assert.deepEqual([await look('abc\n'), await look('def\n'), await look(undefined)], [false, true, false]);
  w.hidden = true;
  const n = w.fetched.length;
  await look('def');
  assert.equal(w.fetched.length, n);
  assert.equal(await open({ revision: 'dev' }).page.checkRevision(), false, 'a page nobody built is of no revision');
});

test('a figure loads what it needs when it comes near, and is drawn again for a control and for the theme', async () => {
  const w = open({ figures: ['fm'], echarts: false });
  await w.near('fm', false);
  w.fire(document, 'dark-mode');
  await settle();
  assert.deepEqual([w.assets, w.charts.length], [[], 0]);
  await w.near('fm');
  assert.deepEqual([w.assets, w.$('fm').dataset.drawn], [['../echarts.min.js'], '1']);
  await w.near('fm');
  assert.equal(w.$('fm').dataset.drawn, '1', 'it is watched no more');
  await w.set('dev', '20');
  assert.deepEqual([w.asked().get('dev'), w.out().carson, w.$('fm').dataset.drawn, w.assets.length, document.querySelector('[data-fig-val="dev"]').textContent], ['20', `${((2 * (20000 + FM.tone)) / 1000).toFixed(1)} kHz`, '2', 1, '20 u']);
  w.fire(document, 'dark-mode');
  await settle();
  assert.equal(w.$('fm').dataset.drawn, '3');
  w.charts[0].on.click({ data: [1, 2] });
  w.charts[0].on.click({});
  assert.equal(w.location.href, '');
  w.charts[0].on.click({ data: { href: '/x/' } });
  assert.equal(w.location.href, '/x/');
});
test('the FM signal: the discriminator reads what was sent, and the spectrum lies in order around the carrier', async () => {
  const w = open({ figures: ['fm'], hash: '#?snr=60&dev=5&tone=1000' });
  await w.near('fm');
  assert.deepEqual(w.out(), { beta: '5.00', carson: '12.0 kHz', rbw: `${Math.round(FM.fs / FM.n)} Hz` });
  const [plane, sent, read, spectrum] = w.option().series.map((s) => s.data);
  assert.deepEqual([plane.length, sent.length, read.length, spectrum.length], [FM.n / 2, FM.n - 1, FM.n - 1, FM.n]);
  const off = Math.sqrt(read.reduce((a, [, v], i) => a + (v - sent[i][1]) ** 2, 0) / read.length);
  assert.ok(off < 0.5, `off by ${off} kHz of 5`);
  assert.ok(spectrum.every(([f], i) => !i || f > spectrum[i - 1][0]));
  assert.deepEqual([spectrum[0][0], Math.max(...spectrum.map((s) => s[1])).toFixed(3)], [-FM.fs / 2e3, '0.000']);
  const outside = spectrum.filter(([f]) => Math.abs(f) > 12).map((s) => s[1]);
  assert.ok(Math.max(...outside) < -30, 'little lies outside Carson\'s bandwidth');
});
test('the gains and the widths of a rate; a radio without that rate goes back to the default, in the address too', async () => {
  const most = Math.max(...GAIN.sources.server.rates);
  const w = open({ figures: ['gain'], hash: `#?rate=${most}&fft=5&lna=8&vga=4&amp=1&src=nobody` });
  await w.near('gain');
  const { bandwidth } = GAIN.sources.server;
  assert.deepEqual([w.control('rate').value, w.control('fft').value, w.control('src', 'server').checked], [String(most), String(GAIN.fft), true]);
  assert.deepEqual([w.out().total, w.out().filter, w.out().decimation], [`${12 + GAIN.amp_db} dB`, `${((most * bandwidth) / 1e6).toFixed(2)} MHz`, `${most / GAIN.channel}x`]);
  w.control('src', 'usb').checked = true;
  w.fire(w.control('src', 'usb'), 'change');
  await settle();
  const fits = GAIN.sources.usb.filters.filter((x) => x <= GAIN.rate * GAIN.sources.usb.bandwidth);
  assert.deepEqual([w.control('rate').value, w.asked().get('rate'), w.asked().get('src'), w.out().filter], [String(GAIN.rate), String(GAIN.rate), 'usb', `${(Math.max(...fits) / 1e6).toFixed(2)} MHz`]);
  await w.set('amp', false);
  assert.deepEqual([w.asked().get('amp'), w.out().total], ['0', '12 dB']);
  await w.set('amp', true);
  assert.equal(w.asked().get('amp'), '1');
  const colour = () => w.option().series[0].itemStyle.color;
  assert.equal(colour(), '#2a78d6');
  document.documentElement.classList.add('dark');
  w.fire(document, 'dark-mode');
  await settle();
  assert.equal(colour(), '#3987e5');
  const picked = open({ figures: ['gain'], hash: '#?src=usb&lna=loud' });
  assert.deepEqual([picked.control('src', 'usb').checked, picked.control('lna').value], [true, String(GAIN.lna.value)]);
});
test('a frame is sent and read back: each field over its own bits, whichever comes first, a pulse or a gap', async () => {
  for (const protocol of PROTOCOLS.filter((p) => p.frame && p.fields)) {
    const w = open({ protocol });
    await w.near('frame');
    // a record whose rows need not agree is proven by one, by its sum or its remainder
    const { times } = protocol.checks.find((c) => c.kind === 'agree') || { times: 1 };
    const none = [`fewer than ${times}`, 'nothing: the frame is not proven, so no reading is shown'];
    assert.equal(w.out().rows, String(protocol.frame.repeats), protocol.id);
    const [line] = w.option().series;
    const { names } = JSON.parse(w.$('frame-props').textContent);
    const areas = line.markArea.data;
    assert.deepEqual(areas.map(([a]) => a.name), protocol.fields.map((f) => (f.name ? names[f.name].label : '')));
    areas.slice(1).forEach(([a], i) => assert.equal(a.xAxis, areas[i][1].xAxis, 'one field begins where the last one ends'));
    const edges = line.data.filter((_, i) => i % 2 === 0);
    const [start, end] = [areas[0][0].xAxis, areas.at(-1)[1].xAxis];
    const inside = edges.filter(([t]) => t > start - 1e-6 && t < end - 1e-6); // both are sums of runs, added in another order
    // two runs a bit, four where its complement follows; a burst of one row ends on a pulse, without the last gap
    const runs = (protocol.line.complement ? 4 : 2) * protocol.frame.bits;
    if (!protocol.line.code) assert.ok([runs, protocol.frame.repeats === 1 ? runs - 1 : runs].includes(inside.length) && inside[0][1] === (protocol.line.first === 'gap' ? 0 : 1), `${protocol.id}: ${inside.length} runs of ${runs}`);
    else assert.ok(inside.length > protocol.frame.bits / 2 && inside.length <= 2 * protocol.frame.bits, `${protocol.id}: ${inside.length} runs of ${protocol.frame.bits} bits`);
    assert.deepEqual([w.option().tooltip.valueFormatter(1), w.option().tooltip.valueFormatter(0)], ['on', 'off']);
    // one gap too long damages one row
    const before = w.out();
    await w.set('lost', '1');
    const left = protocol.frame.repeats - 1;
    assert.deepEqual([w.out().rows, w.out().reading], left < times ? none : [String(left), before.reading], protocol.id);
    await w.set('lost', String(protocol.frame.repeats));
    assert.deepEqual([w.out().rows, w.out().reading], none, protocol.id);
    await w.set('lost', '0');
    await w.set('clock', protocol.line.code ? '2' : '10'); // a line of cells keeps closer time
    assert.equal(w.out().reading, before.reading, `${protocol.id}: a clock a little slow`);
    const flag = protocol.fields.find((f) => typeof protocol.example.values[f.name] === 'boolean');
    if (flag) { await w.set(flag.name, true); assert.match(w.out().reading, new RegExp(`L ${flag.name}: yes`)); assert.match(before.reading, new RegExp(`L ${flag.name}: no`)); }
    assert.deepEqual([w.assets, w.fetched], [['../bands.js'], ['../app/rhai.wasm']]);
  }
});
test('the wave of a record is computed when it is looked at, and again for a number; a module that does not load is asked for again', async () => {
  const w = open({ figures: ['wave'] });
  const [f] = w.page.figures;
  w.broken = 'waves.wasm';
  await assert.rejects(w.page.drawFigure(f), /did not load/);
  w.broken = '';
  assert.deepEqual(await w.page.drawFigure(f), globalThis.WaveglassWave.read(WAVE.wave, WAVE.hertz), 'what the record says');
  assert.deepEqual([w.assets, w.fetched], [['../wave.js', '../wave.js'], Array(2).fill('../assets/waves.wasm')]);
  assert.deepEqual([w.option().series.length, w.option().xAxis.map((a) => a.name)], [4, ['I', 'µs', 'kHz']]);
  w.control('index').value = 2;
  assert.ok(parseFloat((await w.page.drawFigure(f)).occupied) > 1.5 * parseFloat(globalThis.WaveglassWave.read(WAVE.wave, WAVE.hertz).occupied), 'a wider swing is a wider signal');
});
test('a lab runs its own model, marks a task its settings solve, and shows an answer in the controls and the address', async () => {
  const w = open({ lab: 'fit' });
  const went = [];
  w.window.HTMLElement.prototype.scrollIntoView = (how) => went.push(how.behavior);
  const [f] = w.page.figures;
  await w.page.drawFigure(f);
  assert.deepEqual(w.assets, ['../labs/kit.js', '../labs/fit.js']);
  assert.match(w.out().voice, /^\d+ dB$/);
  const found = () => [...document.querySelectorAll('[data-lab-task]')].map((t) => [t.dataset.found, t.querySelector('output').textContent, t.querySelector('details').open]);
  assert.deepEqual(found()[1], [undefined, '', false]);
  document.querySelector('[data-lab-solve="1"]').click();
  await settle();
  assert.deepEqual([w.asked().get('fit.width'), w.control('fit.far').value], ['6', '2.5']);
  assert.deepEqual(found()[1], ['', 'Found', true]);
  assert.deepEqual([found()[0][0], went], [undefined, ['smooth']]);
  // one that runs a module of the page brings it, and draws in the theme's colours
  const c = open({ lab: 'shades', reduce: true });
  c.window.HTMLElement.prototype.scrollIntoView = (how) => went.push(how.behavior);
  await c.page.drawFigure(c.page.figures[0]);
  assert.deepEqual(c.assets, ['../labs/kit.js', '../ramp.js', '../labs/shades.js']);
  document.documentElement.classList.add('dark');
  await c.page.drawFigure(c.page.figures[0]);
  document.querySelector('[data-lab-solve="0"]').click();
  await settle();
  assert.ok(c.charts[0].drawn.length >= 3);
  assert.equal(went.at(-1), 'auto');
});
test('a lab made for this page takes what the page gives, and is drawn again when its box has another shape', async () => {
  const w = open({ lab: 'sequence', given: { table: [[1000, 0], [-1000, 0]], steps: false, turn: 0 } });
  const [f] = w.page.figures;
  await w.page.drawFigure(f);
  assert.match(w.out().wrong, /^0 \/ 64$/); // one bit a symbol: two places, not the four it has where none are given
  const reach = () => w.option().xAxis.max;
  const was = reach();
  const size = async (wide) => { w.wide = wide; w.tell('size', f.box); await settle(); return w.charts[0].drawn.length; };
  assert.equal(await size(800), 1, 'the same shape is not drawn again');
  assert.equal(await size(400), 2);
  assert.ok(reach() < was);
});
test('the page of the API brings its explorer and mounts it', async () => {
  const w = open({ explorer: true });
  await settle();
  assert.deepEqual([w.assets, w.explored], [['../explorer.js'], '../']);
  assert.equal(open().explored, undefined);
});
test('a decoder that does not load is asked for again', async () => {
  const w = open({ protocol: PROTOCOLS.find((p) => p.id === 'ev1527') });
  const [f] = w.page.figures;
  w.broken = 'rhai.wasm';
  await assert.rejects(w.page.drawFigure(f), /did not load/);
  w.broken = '';
  assert.equal((await w.page.drawFigure(f)).rows, '4');
});
