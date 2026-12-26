// The figure around a node graph (src/graph-figure.js) in jsdom, over a drawing the test holds: what of the
// data is drawn for the controls, the address, and what a reader is told when a library does not load. The
// same in a real browser: test/entities.cjs. Run: node --test test/graph-figure.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/i18n.js';
import { guards } from './guards.mjs';
import { load } from './load.mjs';
import { visit } from './visit.mjs';

const settle = () => new Promise((r) => { setImmediate(r); });
const MODES = [{ id: 'm1', about: 'one' }, { id: 'm2', about: 'two' }];
const TOPOLOGY = { modes: MODES, nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
  edges: [{ id: 'e0', from: 'a', to: 'b', modes: ['m1', 'm2'] }, { id: 'e1', from: 'b', to: 'c', modes: ['m2'], first: false }] };
const node = (id, part, modes) => ({ id, label: id, part, modes });
const DAG = { nodes: [node('iq', 'source', ['fm', 'am']), node('fft', 'spectrum', ['fm', 'am']), node('mix', 'receiver', ['fm', 'am']), node('disc', 'receiver', ['fm']), node('audio', 'receiver', ['fm', 'am'])],
  edges: [{ id: 'x', from: 'mix', to: 'disc', modes: ['fm'] }, { id: 'y', from: 'mix', to: 'audio', modes: ['am'] }] };

function made(kind, props, control, values, { hash = '' } = {}) {
  const p = visit(`<head></head><section id="f-frame"><button data-graph-act="in"></button><button data-graph-act="out"></button><button data-graph-act="fit"></button>
    ${values.map((v, i) => `<input type="radio" name="n" data-fig-control="${control}" value="${v}"${i ? '' : ' checked'}>`).join('')}
    <div id="f" data-figure="${kind}"></div><p data-graph-says>how to</p><div data-graph-failed class="hidden"><span></span><button></button></div>
    <output data-fig-out="about"></output><output data-fig-out="edges"></output><output data-fig-out="stages"></output><output data-fig-out="path"></output>
    <script type="application/json" id="f-props">${JSON.stringify(props)}</script></section>`, { hash });
  Object.assign(p.window, { WaveglassI18n: globalThis.WaveglassI18n });
  load('src/graph-figure.js');
  const w = { ...p, views: [], calls: [], takes: true, set: [], tags: () => [...document.querySelectorAll('head script')] };
  p.window.WaveglassGraph = { mount: (box, tools) => { w.tools = tools; w.mounts = (w.mounts || 0) + 1; w.graph = { view: null, zoom: (f) => w.calls.push(f), fit: () => w.calls.push('fit'), restyle: () => w.calls.push('restyle'),
    draw: async (view) => { if (w.breaks) throw new Error('no room'); w.views.push(view); if (w.takes) w.graph.view = view; return w.takes; } }; return w.graph; } };
  w.f = p.window.WaveglassGraphFigure.mount(document.getElementById('f'), { root: '../', start: w.asked(), setParam: (k, v) => w.set.push([k, v]) });
  w.arrive = async () => { for (const t of w.tags()) if (t.onload) t.onload(); await settle(); };
  w.near = async () => { p.tell('near', w.f.frame, { isIntersecting: true }); await w.arrive(); };
  w.out = (k) => document.querySelector(`[data-fig-out="${k}"]`).textContent;
  w.failed = () => { const el = document.querySelector('[data-graph-failed]'); return el.classList.contains('hidden') ? '' : el.querySelector('span').textContent; };
  w.pick = async (v) => { const c = document.querySelector(`input[value="${v}"]`); c.checked = true; p.fire(c, 'change'); await settle(); };
  return w;
}

test('what is drawn for a control: the proven cases', () => {
  const { graphs } = made('topology', TOPOLOGY, 'mode', ['m1']).window.WaveglassGraphFigure;
  for (const [[way, all, nodes], cards, why] of guards('Figure', 'cards')) {
    const { view, out } = graphs.topology({ modes: [{ id: way, about: '' }], nodes: nodes.map((id) => ({ id })), edges: all.map(([from, to, modes]) => ({ from, to, modes })) }, { mode: way });
    assert.deepEqual(view.nodes.map((n) => n.id), cards, why);
    assert.equal(out.edges, String(all.filter((e) => e[2].includes(way)).length));
  }
  for (const [[path, modes], lit, why] of guards('Figure', 'lit')) {
    const { view } = graphs.dag({ nodes: [{ ...node('n', 'receiver', modes) }], edges: [{ modes }] }, { path: path || 'all' });
    assert.deepEqual([view.nodes[0].live, view.edges[0].live], [lit, lit], why);
  }
});
test('nothing loads before the figure is near; then each library once, the drawing and its readouts', async () => {
  const w = made('topology', TOPOLOGY, 'mode', ['m1', 'm2']);
  w.tell('near', w.f.frame, { isIntersecting: false });
  w.f.resize();
  w.fire(document, 'dark-mode');
  assert.deepEqual([w.tags().length, w.f.graph], [0, null]);
  await w.near();
  assert.deepEqual(w.tags().map((t) => t.getAttribute('src')), ['../assets/cytoscape.min.js', '../assets/elk-api.js', '../assets/graph.js']);
  assert.deepEqual([w.views[0].nodes.map((n) => n.id), w.views[0].edges.map((e) => [e.id, e.live]), w.out('about'), w.out('edges'), w.f.box.dataset.drawn], [['a', 'b'], [['e0', true]], 'one', '1', '1']);
  await w.pick('m2');
  assert.deepEqual([w.set, w.views[1].edges.map((e) => [e.id, e.live]), w.out('about'), w.tags().length, w.mounts], [[['mode', 'm2']], [['e0', true], ['e1', false]], 'two', 3, 1]);
  w.takes = false;
  await w.pick('m1');
  assert.equal(w.f.box.dataset.drawn, '2', 'one that a later draw overtook does not count');
});
test('the buttons, the theme, the size of the frame, the words under the drawing and a card\'s page', async () => {
  const w = made('topology', TOPOLOGY, 'mode', ['m1']);
  await w.near();
  for (const b of document.querySelectorAll('[data-graph-act]')) b.click();
  w.fire(document, 'dark-mode');
  assert.deepEqual([w.calls, w.f.box.dataset.drawn], [[1.25, 0.8, 'fit', 'restyle'], '2']);
  w.f.resize();
  assert.equal(w.views[1], w.views[0]);
  w.graph.view = null;
  w.f.resize();
  assert.equal(w.views.length, 2, 'one still laid out takes the size itself');
  const line = document.querySelector('[data-graph-says]');
  w.tools.says('A line');
  assert.equal(line.textContent, 'A line');
  w.tools.says('');
  assert.equal(line.textContent, 'how to');
  w.tools.open('/server/');
  assert.equal(w.location.href, '/server/');
  document.documentElement.style.setProperty('--viz-ink', ' navy ');
  const light = w.tools.colors();
  document.documentElement.classList.add('dark');
  assert.deepEqual([light.ink, light.palette[0], w.tools.colors().palette[0]], ['navy', '#2a78d6', '#3987e5']);
});
test('the path of a mode through the stages, taken from the address; a value nobody offers changes nothing', async () => {
  const w = made('dag', DAG, 'path', ['all', 'fm', 'am'], { hash: '#?path=fm' });
  await w.near();
  assert.deepEqual([w.out('stages'), w.out('path')], ['3', 'mix → disc']);
  assert.deepEqual([w.views[0].nodes.map((n) => [n.slot, n.live]), w.views[0].edges.map((e) => e.live)], [[[0, true], [2, true], [0, true], [0, true], [0, true]], [true, false]]);
  await w.pick('all');
  assert.deepEqual([w.out('stages'), w.out('path')], ['3', 'choose a mode to follow its path']);
  const other = made('dag', DAG, 'path', ['all', 'fm'], { hash: '#?path=ssb' });
  assert.equal(document.querySelector('input:checked').value, 'all');
  assert.equal(other.set.length, 0);
});
test('a library that does not load is named, and the next try asks for that one alone', async () => {
  const w = made('topology', TOPOLOGY, 'mode', ['m1']);
  w.tell('near', w.f.frame, { isIntersecting: true });
  const [first, second, third] = w.tags();
  first.onerror();
  second.onload();
  third.onload();
  await settle();
  assert.deepEqual([w.failed(), w.f.graph], ['cytoscape.min.js did not load', null]);
  document.querySelector('[data-graph-failed] button').click();
  assert.equal(w.tags().length, 4);
  await w.arrive();
  assert.deepEqual([w.failed(), w.views.length], ['', 1]);
  w.breaks = true;
  await w.pick('m1');
  assert.equal(w.failed(), 'no room');
});
test('two draws that wait for the libraries make one drawing', async () => {
  const w = made('topology', TOPOLOGY, 'mode', ['m1', 'm2']);
  w.tell('near', w.f.frame, { isIntersecting: true });
  await w.pick('m2');
  await w.arrive();
  assert.deepEqual([w.mounts, w.views.length], [1, 2]);
});
