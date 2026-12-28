// The selector against the application's own DOM. test/radios.cjs covers layout
// and the real browser's focus and device lifecycle.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

globalThis.document = { addEventListener() {} };
for (const f of ['gear/state', 'gear/page', 'radios']) await import(`../src/${f}.js`);
const { WaveglassRadioChoice, WaveglassRadioRows, WaveglassRadios } = globalThis;
function dom() {
  const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
  const { window } = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''));
  globalThis.document = window.document;
  const $ = (id) => document.getElementById(id);
  const scrolled = [];
  window.HTMLElement.prototype.scrollIntoView = function () { scrolled.push(this); };
  return { $, window, scrolled };
}

test('a later choice cancels only the previous choice on this page', () => {
  const select = WaveglassRadioChoice();
  const other = WaveglassRadioChoice()();
  const first = select();
  const second = select();
  assert.ok(first.aborted && !second.aborted && !other.aborted);
  select();
  assert.ok(second.aborted);
});

test('a way tells the store its radios, and a press chooses one that is not in use already', () => {
  const { gear } = globalThis.WaveglassDevicesPage;
  const chosen = [];
  const paint = WaveglassRadioRows({ attr: 'address', title: 'At an address', onChoose: (id) => chosen.push(id) });
  const radio = (id, tone = 'on') => ({ id, name: `Radio ${id}`, about: id, tone });
  paint([radio('a'), radio('b', 'off')]);
  const of = (id) => gear.get().devices.find((d) => d.id === `address:${id}`);
  assert.deepEqual([of('a').reach, of('b').reach, of('a').name], [true, false, 'Radio a']);
  const kept = {};
  globalThis.WaveglassDevicesPage.attach({ store: (name, value) => { if (value) kept[name] = value; return kept[name]; } }); // as Alpine keeps it
  const press = (id) => kept.gear.choose(id);
  press('address:a');
  gear.send({ type: 'open', id: 'address:a' });
  gear.send({ type: 'show', id: 'address:a' });
  gear.send({ type: 'opened', id: 'address:a' });
  press('address:a');
  assert.deepEqual(chosen, ['a'], 'the one in use is not opened again');
  gear.send({ type: 'open', id: 'address:b' });
  press('address:a');
  gear.send({ type: 'failed', id: 'address:b', why: 'away' });
  gear.send({ type: 'failed', id: 'address:a', why: 'away' });
  press('address:a');
  assert.deepEqual(chosen, ['a', 'a', 'a'], 'kept while another is called, and tried again when it stopped');
  WaveglassRadioRows({ attr: 'home', title: 'Built in', onChoose() {} })([radio('sim')]);
});

test('each key leads to a row that is there', () => {
  const to = WaveglassRadios.destination;
  assert.deepEqual(['Home', 'End', 'ArrowDown', 'ArrowUp', 'Tab'].map((k) => [to(k, 0, 3), to(k, 2, 3), to(k, -1, 3), to(k, -1, 0)]),
    [[0, 0, 0, -1], [2, 2, 2, -1], [1, 0, 0, -1], [2, 1, 2, -1], [-1, -1, -1, -1]]);
});

test('keyboard, backdrop, focus, resizing and the ways to one more', () => {
  const { $, window, scrolled } = dom();
  const wide = new window.EventTarget();
  wide.matches = false;
  let closed = 0;
  const menu = WaveglassRadios({ $, wide, onClose: () => { closed += 1; } });
  const panel = $('radio-panel');
  const button = $('btn-radio');
  $('btn-add').insertAdjacentHTML('beforebegin', '<ul><li><button type="button" id="a-row">Radio</button></li></ul>'); // Alpine draws them
  const first = $('a-row');
  const last = $('btn-add');
  const key = (name, target = document.activeElement) =>
    !target.dispatchEvent(new window.KeyboardEvent('keydown', {
      bubbles: true, cancelable: true, key: name,
    }));
  const point = (target) => target.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  menu.close();
  point(document.body);
  assert.equal(closed, 0, 'what is not open is not closed');
  wide.dispatchEvent(new window.Event('change'));
  button.click();
  menu.open();
  assert.ok(menu.isOpen());
  assert.equal(document.activeElement, panel);
  assert.equal(key('ArrowDown'), false);
  assert.equal(key('ArrowDown', $('in-remote-key')), false);
  assert.equal(key('Tab'), false);
  last.click();
  assert.deepEqual([$('add-device').classList.contains('hidden'), last.getAttribute('aria-expanded')], [false, 'true']);
  last.click();
  assert.ok($('add-device').classList.contains('hidden'));
  panel.focus();
  for (const b of [first, last]) {
    Object.defineProperty(b, 'offsetParent', { value: panel });
    b.disabled = false;
  }
  assert.equal(key('Tab'), false);
  assert.ok(key('ArrowUp'));
  assert.equal(document.activeElement, last);
  for (const [k, el] of [['ArrowDown', first], ['ArrowDown', last], ['ArrowUp', first],
    ['ArrowUp', last], ['Home', first], ['End', last]]) {
    assert.ok(key(k));
    assert.equal(document.activeElement, el);
  }
  last.disabled = true;
  first.focus();
  assert.ok(key('ArrowDown'));
  assert.equal(document.activeElement, first);
  wide.matches = true;
  wide.dispatchEvent(new window.Event('change'));
  assert.ok($('radio-backdrop').classList.contains('hidden'));
  point(panel);
  point(button);
  assert.ok(menu.isOpen());
  assert.ok(key('Escape'));
  assert.equal(document.activeElement, button);
  key('Escape', document.body);
  menu.open();
  key('ArrowDown', document.body);
  key('Escape', button);
  assert.ok(menu.isOpen());
  key('Escape', document.body); // the focus went with a row that is gone
  assert.equal(document.activeElement, button);
  first.setAttribute('aria-pressed', 'true');
  menu.open();
  assert.equal(document.activeElement, first);
  assert.equal(scrolled.at(-1), first);
  point(document.body);
  assert.ok(!menu.isOpen());
  for (const close of [button, $('radio-panel-close'), $('radio-backdrop')]) {
    menu.open();
    close.click();
    assert.ok(!menu.isOpen());
  }
  assert.equal(closed, 6, 'each way out of the selector tells the page to drop what it was asking for');
});

test('the README says how a radio gets a job, and links an example of each kind', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const section = /^\*\*Give a radio a job\.\*\*[\s\S]*?(?=^#|^\*\*[A-Z])/m.exec(readme);
  assert.ok(section, 'a merge that takes one side of the README whole loses it');
  for (const file of readdirSync(new URL('../examples/jobs/', import.meta.url))) assert.ok(section[0].includes(`(examples/jobs/${file})`), file);
});
