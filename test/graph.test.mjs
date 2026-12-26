// The node graphs (src/graph.js) over the real Cytoscape and the real ELK, without a canvas: what is laid
// out, drawn, said and moved, by mouse, wheel, fingers and keys. The same in a real browser:
// test/entities.cjs. Run: node --test test/graph.test.mjs
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { guards } from './guards.mjs';
import { close, libraries, workers } from './layout.mjs';
import { load } from './load.mjs';
import { until, visit, width } from './visit.mjs';

const colors = () => ({ ink: '#111111', muted: '#888888', surface: '#ffffff', palette: ['#2a78d6', '#eb6834'] });
after(close);

function made(w = 1000) {
  const p = visit('<section><div id="box"></div></section>');
  libraries(p.window);
  load('src/graph.js');
  const box = document.getElementById('box');
  width(box, w);
  box.getBoundingClientRect = () => ({ left: 10, top: 20 });
  const said = [];
  const opened = [];
  const g = p.window.WaveglassGraph.mount(box, { root: '/', colors, says: (t) => said.push(t), open: (h) => opened.push(h) });
  const full = (on) => box.parentElement.classList.toggle('viz-max', on);
  return { ...p, box, g, cy: g.cy, said, opened, full, at: () => ({ ...g.cy.pan(), zoom: g.cy.zoom() }) };
}
const node = (id, more = {}) => ({ id, label: `the/${id}`, href: `/${id}`, slot: 0, live: true, ...more });
const edge = (id, from, to, more = {}) => ({ id, from, to, label: id, says: `${id} says`, live: true, ...more });
// a goes to b twice and past it to c: one of the lines has to bend
const VIEW = { nodes: [node('a'), node('b'), node('c', { live: false })],
  edges: [edge('ab', 'a', 'b'), edge('again', 'a', 'b'), edge('bc', 'b', 'c', { label: '', live: false }), edge('ac', 'a', 'c')] };
const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-6, `${why}: ${a} is not ${b}`);

test('between the layout and the drawing: the proven cases', () => {
  const { window: { WaveglassGraph: graph } } = made();
  for (const [[all], lines, why] of guards('Graph', 'merged')) {
    const edges = all.map(([from, to, words], id) => ({ id, from, to, label: words.join(' · '), says: words.join('; ') }));
    const got = graph.merged({ nodes: 'kept', edges });
    assert.deepEqual([got.nodes, got.edges.map((e) => [e.from, e.to, e.label, e.says])], ['kept', lines.map(([a, b, words]) => [a, b, words.join(' · '), words.join('; ')])], why);
  }
  for (const [[dx, dy, px, py], [along, beside], why] of guards('Graph', 'bend')) {
    const { weights: [w], distances: [d] } = graph.segments({ x: 7, y: 9 }, { x: 7 + dx, y: 9 + dy }, [{ x: 7 + px, y: 9 + py }]);
    near(w * (dx * dx + dy * dy), along, why);
    near(d * Math.hypot(dx, dy), beside, why);
  }
  for (const [[least, most, asked], is, why] of guards('Graph', 'zoom')) assert.equal(graph.within(least, most, asked), is, why);
  for (const [[room, w, h], is, why] of guards('Graph', 'height')) assert.equal(graph.heightOf({ width: w, height: h }, room), is, why);
});
test('a wide box: from left to right, no card on another, each line from card to card by the bends of the layout', async () => {
  const { g, cy, box } = made();
  assert.equal(await g.draw(VIEW), true);
  assert.deepEqual([g.dir, cy.nodes('.card').length, cy.edges().length, cy.nodes('.word').map((n) => n.data('label'))], ['RIGHT', 3, 4, ['ab', 'again', 'ac']]);
  const x = (id) => cy.getElementById(id).position('x');
  assert.ok(x('b') - x('a') > 176 && x('c') - x('b') > 176);
  assert.ok(cy.edges('.bent').length > 0, 'one goes round');
  assert.deepEqual([cy.elements('.dim').map((e) => e.id()), cy.getElementById('ab').hasClass('live')], [['c', 'bc'], true]);
  assert.equal(cy.getElementById('a').style('label'), 'the/\u200ba');
  assert.equal(cy.getElementById('a').style('text-max-width'), '158px');
  assert.match(box.style.height, /^\d+px$/);
  assert.equal(box.style.touchAction, 'pan-y');
  const b = cy.elements().renderedBoundingBox({ includeLabels: false });
  assert.ok(cy.zoom() <= 1 && b.x1 >= 0 && b.x2 <= 1000, 'it fits and is not blown up');
  g.restyle();
  assert.equal(cy.edges().first().style('line-color'), 'rgb(235,104,52)', 'a live one in the colour of the focus');
});
test('a narrow box: from top to bottom, and what goes the same way is one line that says it all', async () => {
  const { g, cy } = made(360);
  await g.draw(VIEW);
  assert.equal(g.dir, 'DOWN');
  assert.deepEqual(cy.edges().map((e) => e.data('label')).sort(), ['', 'ab · again', 'ac']);
  assert.equal(cy.getElementById('ab').data('says'), 'ab says; again says');
  const short = made(360);
  await short.g.draw({ nodes: [node('a')], edges: [] });
  assert.equal(short.g.dir, 'RIGHT', 'one that fits stays');
  const wide = made(640);
  await wide.g.draw({ nodes: ['a', 'b', 'c', 'd', 'e'].map((id) => node(id)), edges: [edge('1', 'a', 'b'), edge('2', 'b', 'c'), edge('3', 'c', 'd'), edge('4', 'd', 'e')] });
  assert.equal(wide.g.dir, 'DOWN', 'a wide one turns too where it would not read');
  // one card wider than its box: no direction is narrower
  const slit = made(100);
  await slit.g.draw({ nodes: [node('a')], edges: [] });
  assert.equal(slit.g.dir, 'RIGHT');
});
test('of two draws at once the later stands, and a box that changed meanwhile is laid out again', async () => {
  const { g, box, tell } = made();
  assert.deepEqual(await Promise.all([g.draw(VIEW), g.draw(VIEW)]), [false, true]);
  const drawing = g.draw(VIEW);
  width(box, 360);
  assert.equal(await drawing, true);
  assert.deepEqual([g.width, g.dir], [360, 'DOWN']);
  const { seq } = g;
  tell('size', box);
  assert.equal(g.seq, seq, 'the same width draws nothing');
  width(box, 0);
  tell('size', box);
  assert.equal(g.seq, seq, 'nor does a hidden box');
  width(box, 1000);
  tell('size', box);
  await until(() => g.width === 1000);
  assert.equal(g.dir, 'RIGHT');
});
test('a layout whose worker does not load says so, and the next one starts another', async () => {
  const { g } = made();
  const drawing = g.draw(VIEW);
  const worker = workers.at(-1);
  worker.fail();
  await assert.rejects(drawing, /elk-worker\.min\.js did not load/);
  assert.deepEqual([worker.url, worker.terminated], ['/assets/elk-worker.min.js', true]);
  assert.equal(await g.draw(VIEW), true);
  assert.notEqual(workers.at(-1), worker);
});
test('what is under the pointer is lit with its connections and said; a tap opens a card and says a line', async () => {
  const { g, cy, box, said, opened } = made();
  await g.draw(VIEW);
  const [a, bc] = ['a', 'bc'].map((id) => cy.getElementById(id));
  a.emit('mouseover');
  assert.deepEqual([box.style.cursor, said.at(-1), cy.elements('.far').map((e) => e.id())], ['pointer', 'the/a', ['bc']]);
  assert.equal(cy.edges('.near').length, 3);
  a.emit('mouseout');
  assert.deepEqual([box.style.cursor, said.at(-1), cy.elements('.far, .near').length], ['', '', 0]);
  bc.emit('mouseover');
  assert.deepEqual([box.style.cursor, said.at(-1), cy.edges('.near').map((e) => e.id())], ['', 'bc says', ['bc']]);
  bc.emit('mouseout');
  bc.emit('tap');
  assert.equal(said.at(-1), 'bc says');
  a.emit('tap');
  assert.deepEqual(opened, ['/a']);
});
test('a plain wheel is the page\'s; with Ctrl, Cmd or in full screen it zooms at the pointer', async () => {
  const { g, cy, box, said, fire, full, at } = made();
  await g.draw(VIEW);
  const was = at();
  assert.equal(fire(box, 'wheel', { deltaY: -120 }).defaultPrevented, false);
  assert.deepEqual([at(), said.at(-1)], [was, 'Hold Ctrl or ⌘ and turn the wheel to zoom.']);
  const under = (x, y) => { const { x: px, y: py, zoom } = at(); return [(x - px) / zoom, (y - py) / zoom]; };
  for (const more of [{ ctrlKey: true }, { metaKey: true }, {}]) {
    full(!Object.keys(more).length);
    const [zoom, point] = [cy.zoom(), under(200, 100)];
    assert.equal(fire(box, 'wheel', { deltaY: -60, clientX: 210, clientY: 120, ...more }).defaultPrevented, true);
    near(cy.zoom(), zoom * Math.exp(0.2), 'closer');
    under(200, 100).forEach((v, i) => near(v, point[i], 'what the pointer is on stays under it'));
  }
});
test('the keys move, zoom and fit; the browser\'s own and all others are left alone', async () => {
  const { g, box, cy, fire, full, at } = made();
  await g.draw(VIEW);
  const was = at();
  const press = (key, more) => fire(box, 'keydown', { key, ...more }).defaultPrevented;
  for (const [key, dx, dy] of [['ArrowLeft', 60, 0], ['ArrowRight', -60, 0], ['ArrowUp', 0, 60], ['ArrowDown', 0, -60]]) {
    const { x, y } = at();
    assert.ok(press(key));
    assert.deepEqual(at(), { x: x + dx, y: y + dy, zoom: was.zoom }, key);
  }
  assert.ok(press('+') && cy.zoom() > was.zoom && press('-'));
  near(cy.zoom(), was.zoom, 'in and out');
  assert.ok(press('0'));
  assert.deepEqual(at(), was);
  assert.deepEqual([press('x'), press('ArrowLeft', { ctrlKey: true }), press('ArrowLeft', { metaKey: true }), press('ArrowLeft', { altKey: true }), at()], [false, false, false, false, was]);
  full(true);
  width(box, 3000, 2000);
  box.style.height = '';
  g.fit();
  assert.ok(cy.zoom() > 1, 'full screen: as large as it goes');
  await g.draw(VIEW);
  assert.deepEqual([box.style.height, box.style.touchAction], ['', 'none']);
});
test('a mouse drag moves the drawing and opens nothing; a click with a tremble still does', async () => {
  const { g, cy, box, window, opened, fire, at } = made();
  await g.draw(VIEW);
  const was = at();
  fire(window, 'pointermove', { clientX: 5, clientY: 5 });
  fire(box, 'pointerdown', { pointerType: 'mouse', button: 2, clientX: 0, clientY: 0 });
  fire(box, 'pointerdown', { pointerType: 'touch', button: 0, clientX: 0, clientY: 0 });
  fire(window, 'pointermove', { clientX: 50, clientY: 50 });
  assert.deepEqual(at(), was, 'only the main button of a mouse');
  fire(box, 'pointerdown', { pointerType: 'mouse', button: 0, clientX: 100, clientY: 100 });
  fire(window, 'pointermove', { clientX: 102, clientY: 101 });
  cy.getElementById('a').emit('tap');
  assert.equal(opened.length, 1);
  fire(window, 'pointermove', { clientX: 140, clientY: 110 });
  fire(window, 'pointerup');
  fire(window, 'pointermove', { clientX: 500, clientY: 500 });
  assert.deepEqual([at().x - was.x, at().y - was.y], [40, 10]);
  cy.getElementById('a').emit('tap');
  assert.equal(opened.length, 1, 'a drag chooses nothing');
});
test('fingers: one is the page\'s, two pinch and move, and in full screen one moves the drawing', async () => {
  const { g, cy, box, opened, fire, full, at } = made();
  await g.draw(VIEW);
  const touch = (type, ...points) => fire(box, type, { touches: points.map(([x, y]) => ({ clientX: 10 + x, clientY: 20 + y })) }).defaultPrevented;
  let was = at();
  touch('touchstart', [100, 100]);
  assert.equal(touch('touchmove', [100, 105]), false);
  touch('touchend');
  cy.getElementById('a').emit('tap');
  assert.deepEqual([at(), opened.length], [was, 1], 'a tap that trembles');
  touch('touchstart', [100, 100]);
  touch('touchmove', [100, 60]);
  cy.getElementById('a').emit('tap');
  assert.deepEqual([at(), opened.length], [was, 1], 'a swipe is no choice');
  assert.equal(touch('touchstart', [100, 100], [200, 100]), true);
  touch('touchmove', [80, 110], [240, 110]);
  near(at().zoom, was.zoom * 1.6, 'as far as they part');
  touch('touchend');
  full(true);
  was = at();
  touch('touchstart', [100, 100]);
  assert.equal(touch('touchmove', [130, 100]), true);
  touch('touchmove', [140, 95]);
  assert.deepEqual([at().x - was.x, at().y - was.y], [40, -5]);
});
test('full screen: when one of two fingers leaves, the drawing goes on from the other and does not jump', async () => {
  const { g, box, fire, full, at } = made();
  await g.draw(VIEW);
  full(true);
  const touch = (type, ...points) => fire(box, type, { touches: points.map(([x, y]) => ({ clientX: 10 + x, clientY: 20 + y })) });
  touch('touchstart', [100, 100]);
  touch('touchstart', [100, 100], [300, 100]);
  touch('touchmove', [150, 100], [350, 100]);
  touch('touchend', [350, 100]); // the first one is lifted
  const was = at();
  touch('touchmove', [353, 101]);
  near(at().x - was.x, 3, 'as far as the finger went');
  near(at().y - was.y, 1, 'and no farther');
});
