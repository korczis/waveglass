// The selector of radios in the top bar (src/radios.js) over the page's own HTML in jsdom: its rows, its keys
// and what opens and closes it. In a real browser: test/radios.cjs. Run: node --test test/radios.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { guards } from './guards.mjs';

const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const { window } = new JSDOM(html);
Object.assign(globalThis, { window, document: window.document });
window.HTMLElement.prototype.scrollIntoView = () => {}; // jsdom has no layout
await import('../src/radios.js');
const { WaveglassRadioChoice, WaveglassRadioRows, WaveglassRadioAction, WaveglassRadios } = globalThis;
const $ = (id) => window.document.getElementById(id);
const item = (id, more = {}) => ({ id: String(id), name: `n${id}`, about: 'here', tone: 'on', current: false, ...more });
function rows() {
  const list = document.createElement('ul');
  document.body.append(list);
  const chosen = [];
  const paint = WaveglassRadioRows({ list, attr: 'x', onChoose: (id, b) => chosen.push([id, b]) });
  return { list, chosen, paint, ids: () => [...list.children].map((li) => Number(li.firstChild.dataset.x)) };
}

test('which rows there are after a refresh: the proven cases', () => {
  for (const [[keep, there, items], is, why] of guards('Radios', 'rows')) {
    const r = rows();
    r.paint(there.map((id) => item(id)));
    r.paint(items.map((id) => item(id)), { keep: keep === null ? undefined : String(keep) });
    assert.deepEqual(r.ids(), is, why);
  }
});
test('a row is changed in place, says how its radio fares by shape too, and only another one is chosen', () => {
  const r = rows();
  const made = r.paint([item(1, { current: true }), item(2, { tone: 'idle' })]);
  const [one, two] = r.list.children;
  assert.equal(made.get('1'), one);
  const words = one.querySelector('[data-name]').firstChild;
  r.paint([item(1, { current: true, about: 'gone', tone: 'off' }), item(2, { tone: 'idle' })]);
  assert.equal(one.querySelector('[data-name]').firstChild, words, 'the same name is not written again');
  assert.equal(one.querySelector('[data-about]').textContent, 'gone');
  assert.deepEqual([one, two].map((li) => /rounded-\S+/.exec(li.querySelector('[data-dot]').className)[0]), ['rounded-xs', 'rounded-full']);
  one.firstChild.click();
  two.click(); // beside the button
  two.querySelector('[data-name]').click();
  assert.deepEqual(r.chosen, [['2', two.firstChild]]);
});

const wide = Object.assign(new window.EventTarget(), { matches: false });
const radios = WaveglassRadios({ $, wide, onClose() {} });
const panel = $('radio-panel');
const key = (el, k) => { let out = 0; const up = () => { out += 1; }; document.addEventListener('keydown', up); const e = new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); el.dispatchEvent(e); document.removeEventListener('keydown', up); return [e.defaultPrevented, out]; };
const press = (el) => el.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
const state = () => [radios.isOpen(), $('btn-radio').getAttribute('aria-expanded'), !$('radio-backdrop').classList.contains('hidden')];
/** `n` buttons that are laid out, and one that is not. */
function choices(n) {
  for (const b of panel.querySelectorAll('li, [data-way]')) b.remove();
  const ul = document.createElement('ul');
  ul.innerHTML = `${'<li><button>x</button><button>more</button></li>'.repeat(n)}<li><button id="unseen">x</button></li><li><button id="off" disabled>x</button></li>`;
  panel.append(ul);
  const all = [...ul.querySelectorAll('li > button:first-child')].slice(0, n);
  for (const b of [...all, $('off')]) Object.defineProperty(b, 'offsetParent', { value: panel });
  return all;
}

test('the button opens it over the page on a phone and beside it on a desktop, and gets the focus back', () => {
  $('btn-radio').click();
  assert.deepEqual([state(), document.activeElement], [[true, 'true', true], panel]);
  radios.open();
  wide.matches = true;
  wide.dispatchEvent(new window.Event('change'));
  assert.deepEqual(state(), [true, 'true', false]);
  $('btn-radio').click();
  assert.deepEqual([state(), document.activeElement], [[false, 'false', false], $('btn-radio')]);
  wide.matches = false;
  wide.dispatchEvent(new window.Event('change'));
  assert.deepEqual(state(), [false, 'false', false], 'a new width opens nothing');
  for (const closes of ['radio-panel-close', 'radio-backdrop']) { radios.open(); $(closes).click(); assert.equal(radios.isOpen(), false, closes); }
});
test('a press beside it closes it and leaves the focus there; one in it or on its button does not', () => {
  const [first] = choices(2);
  first.setAttribute('aria-pressed', 'true');
  press(document.body);
  radios.open();
  assert.equal(document.activeElement, first, 'the radio this page shows');
  press(first);
  press($('radio-name'));
  assert.equal(radios.isOpen(), true);
  press(document.body);
  assert.deepEqual([radios.isOpen(), document.activeElement], [false, first]);
  radios.close();
  assert.equal(document.activeElement, first, 'one that is closed takes no focus');
});
test('the arrows go through what can be pressed, and the page\'s own keys do not hear them: the proven cases', () => {
  radios.open();
  for (const [name, k] of [['down', 'ArrowDown'], ['up', 'ArrowUp']]) {
    for (const [[n, i], to, why] of guards('Radios', name)) {
      const all = choices(n);
      (all[i] || panel).focus();
      assert.deepEqual(key(document.activeElement, k), [true, 0]);
      assert.equal(all.indexOf(document.activeElement), to, why);
    }
  }
  const all = choices(3);
  key(panel, 'End');
  assert.equal(document.activeElement, all[2]);
  key(panel, 'Home');
  assert.equal(document.activeElement, all[0]);
  assert.deepEqual(key(all[0], 'a'), [false, 0]);
  const input = document.createElement('input');
  panel.append(input);
  assert.deepEqual(key(input, 'ArrowDown'), [false, 0], 'in a field they move the caret');
  choices(0);
  assert.deepEqual(key(panel, 'ArrowDown'), [false, 0]);
  assert.deepEqual([key(panel, 'Escape'), radios.isOpen()], [[true, 0], false]);
});
test('the button says which radio it is and how it fares', () => {
  radios.paint({ name: 'Attic', state: 'live', tone: 'on' });
  assert.deepEqual([$('radio-name').textContent, $('conn-badge').textContent, $('btn-radio').title], ['Attic', 'live', 'Attic: live']);
  assert.match($('radio-dot').className, /bg-success/);
});

/** The page anew: these tests hold it as it is served, with nothing left of the ones above. */
function dom() {
  const { window } = new JSDOM(html);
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

test('refresh keeps identity and focus, and clicks skip the current row', () => {
  const { $ } = dom();
  const list = $('home-list');
  const clicks = [];
  const paint = WaveglassRadioRows({ list, attr: 'home', onChoose: (id, b) => clicks.push([id, b]) });
  const a = { id: 'a', name: '<radio>', about: 'USB', tone: 'off' };
  const b = { ...a, id: 'b', name: 'Radio', current: true };
  const rows = paint([a, b]);
  const first = rows.get('a').firstChild;
  first.focus();
  assert.equal(first.querySelector('[data-name]').textContent, a.name);
  list.click();
  rows.get('b').firstChild.click();
  first.querySelector('[data-about]').click();
  assert.deepEqual(clicks, [['a', first]]);
  paint([b], { keep: 'a' });
  assert.equal(document.activeElement, first);
  paint([{ ...a, current: true, tone: 'on' }]);
  assert.equal(list.children.length, 1);
  assert.equal(first.getAttribute('aria-pressed'), 'true');
  assert.equal(document.activeElement, first);
  const button = $('btn-radio-flipper');
  const action = WaveglassRadioAction(button, 'Flipper Zero', 'Web Serial');
  action('Connect', 'idle');
  action('Disconnect', 'on');
  assert.equal(button.querySelector('[data-action]').textContent, 'Disconnect');
  assert.equal(button.querySelector('[data-about]').textContent, 'Web Serial');
});

test('keyboard, backdrop, focus, resizing and unavailable USB controls', () => {
  const { $, window, scrolled } = dom();
  const wide = new window.EventTarget();
  wide.matches = false;
  let closed = 0;
  const menu = WaveglassRadios({ $, wide, onClose: () => { closed += 1; } });
  const panel = $('radio-panel');
  const button = $('btn-radio');
  const first = $('btn-radio-flipper');
  const last = $('btn-usb');
  const key = (name, target = document.activeElement) =>
    !target.dispatchEvent(new window.KeyboardEvent('keydown', {
      bubbles: true, cancelable: true, key: name,
    }));
  const point = (target) => target.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  menu.paint({ name: 'Sim', state: 'idle', tone: 'idle' });
  assert.equal(button.title, 'Sim: idle');
  menu.close();
  point(document.body);
  assert.equal(closed, 0, 'what is not open is not closed');
  wide.dispatchEvent(new window.Event('change'));
  button.click();
  menu.open();
  assert.ok(menu.isOpen());
  assert.equal(document.activeElement, panel);
  assert.equal(key('ArrowDown'), false);
  assert.equal(key('ArrowDown', $('in-address')), false);
  assert.equal(key('Tab'), false);
  $('radio-usb-shortcut').click();
  assert.equal(document.activeElement, $('usb'));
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
  $('radio-usb-shortcut').click();
  assert.equal(document.activeElement, first);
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
  assert.equal(closed, 5, 'each way out of the selector tells the page to drop what it was asking for');
});
