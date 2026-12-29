// The tips (src/tips.js) over jsdom, which lays nothing out: the sizes are the test's, and so is the clock.
// In a real browser: test/e2e.cjs. Run: node --test test/tips.test.mjs
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { guards } from './guards.mjs';

const { window } = new JSDOM('<main></main>');
const { document } = window;
Object.assign(globalThis, { window, document, innerWidth: 1000, innerHeight: 800, addEventListener: window.addEventListener.bind(window) });
let up = false;
Object.assign(window.HTMLElement.prototype, { showPopover() { up = true; }, hidePopover() { up = false; } });
mock.timers.enable({ apis: ['setTimeout'] });
await import('../src/tips.js');
const tip = document.getElementById('tip');
let size = [100, 30];
for (const [i, k] of ['offsetWidth', 'offsetHeight'].entries()) Object.defineProperty(tip, k, { get: () => size[i] });

const main = document.querySelector('main');
function control(attrs = 'title="Seek up"', box = {}) {
  main.innerHTML = `<button ${attrs}><i>x</i></button><p>text</p>`;
  const b = main.firstChild;
  b.getBoundingClientRect = () => ({ top: 100, bottom: 140, left: 200, width: 40, ...box });
  b.matches = (sel) => (sel === ':focus-visible' ? b.byKey !== false : window.Element.prototype.matches.call(b, sel));
  return b;
}
const fire = (el, type, more = {}) => el.dispatchEvent(Object.assign(new window.Event(type, { bubbles: true }), more));
const over = (el, more) => fire(el, 'pointerover', more);
const wait = (ms) => mock.timers.tick(ms);
const key = (k) => fire(document, 'keydown', { key: k });
beforeEach(() => { key('Escape'); size = [100, 30]; });

test('it stands where it is proven to: in the window, and off its control', () => {
  for (const [[inner, x, cw, w], left, line] of guards('Tips', 'left')) {
    [globalThis.innerWidth, size] = [inner / 2, [w / 2, 30]];
    over(control(undefined, { left: x / 2, width: cw / 2 }));
    wait(350);
    assert.equal(tip.style.left, `${left / 2}px`, line);
    key('Escape');
  }
  globalThis.innerWidth = 1000;
  for (const [[inner, top, bottom, h], y, line] of guards('Tips', 'upper')) {
    [globalThis.innerHeight, size] = [inner / 2, [100, h / 2]];
    over(control(undefined, { top: top / 2, bottom: bottom / 2 }));
    wait(350);
    assert.equal(tip.style.top, `${y / 2}px`, line);
    key('Escape');
  }
  globalThis.innerHeight = 800;
});
test('a pointer that rests on a control opens its tip, one that passes by does not, and the title comes back', () => {
  const b = control('title="Seek up" aria-describedby="more"');
  over(b.firstChild);
  wait(349);
  assert.equal(up, false);
  wait(1);
  assert.deepEqual([up, tip.textContent, b.hasAttribute('title'), b.getAttribute('aria-describedby')], [true, 'Seek up', false, 'more tip']);
  over(tip); // it can be read
  wait(1000);
  over(b.firstChild);
  wait(1000);
  assert.equal(up, true);
  over(main.lastChild);
  wait(150);
  assert.deepEqual([up, b.title, b.getAttribute('aria-describedby')], [false, 'Seek up', 'more']);
  over(b);
  wait(100);
  over(main.lastChild);
  wait(1000);
  assert.equal(up, false, 'it only passed by');
  over(b, { pointerType: 'touch' });
  wait(1000);
  assert.equal(up, false, 'a finger opens none');
});
test('the keyboard opens it at once, a click with the mouse does not', () => {
  const b = control();
  fire(b, 'focusin');
  wait(0);
  assert.deepEqual([up, b.getAttribute('aria-describedby')], [true, 'tip']);
  fire(b, 'focusout');
  assert.deepEqual([up, b.hasAttribute('aria-describedby')], [false, false]);
  b.byKey = false;
  fire(b, 'focusin');
  wait(10);
  assert.equal(up, false);
  fire(main.lastChild, 'focusin');
  fire(document, 'focusin'); // the document itself has no closest()
  wait(10);
  assert.equal(up, false);
});
test('what a script says anew while the tip is open stands', () => {
  const b = control();
  over(b);
  wait(350);
  b.title = 'Stop';
  key('a');
  assert.equal(up, true);
  key('Escape');
  assert.deepEqual([up, b.title], [false, 'Stop']);
});
test('a control that is gone or lost its words opens nothing, and one that has its tip keeps it', () => {
  const gone = control();
  over(gone);
  gone.remove();
  wait(350);
  const mute = control();
  over(mute);
  mute.title = '';
  wait(350);
  assert.equal(up, false);
  const b = control();
  over(b);
  fire(b, 'focusin');
  wait(0);
  assert.equal(up, true);
  wait(350); // the pointer's own time comes too
  assert.deepEqual([up, b.hasAttribute('title')], [true, false]);
});
test('it goes with a press, with a new size, and with a scroll that carries its control away', () => {
  const b = control();
  const open = () => { over(b); wait(350); assert.equal(up, true); };
  open();
  fire(b, 'pointerdown');
  assert.equal(up, false);
  open();
  fire(window, 'resize');
  assert.equal(up, false);
  open();
  fire(main.lastChild, 'scroll');
  assert.equal(up, true, 'another list');
  fire(main, 'scroll');
  assert.equal(up, false);
  fire(main, 'scroll');
});
