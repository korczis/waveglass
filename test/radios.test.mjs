// The selector against the application's own DOM. test/radios.cjs covers layout
// and the real browser's focus and device lifecycle.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/radios.js';

const { WaveglassRadioChoice, WaveglassRadioRows, WaveglassRadioAction, WaveglassRadios } = globalThis;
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
