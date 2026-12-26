// The recorder's controls (src/clip.js), over elements a test can press. Run: node --test test/clip.test.mjs
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import '../src/flac.js';
import '../src/recorder.js';
import '../src/clip.js';

const g = globalThis;
class El extends EventTarget {
  constructor() {
    super();
    Object.assign(this, { attributes: {}, dataset: {}, children: [], style: {}, words: '', disabled: false, offsetWidth: 200, offsetHeight: 150 });
    const names = new Set(['hidden']);
    this.classList = { add: (n) => names.add(n), remove: (n) => names.delete(n), toggle: (n, on) => (on ? names.add(n) : names.delete(n)), contains: (n) => names.has(n) };
  }
  set textContent(t) { this.words = t; this.children = []; }
  get textContent() { return this.words; }
  set innerHTML(_) { this.children = [new El(), new El()]; }
  get firstChild() { return this.children[0]; }
  get lastChild() { return this.children.at(-1); }
  setAttribute(k, v) { this.attributes[k] = v; }
  getAttribute(k) { return this.attributes[k]; }
  append(e) { this.children.push(e); }
  querySelectorAll() { return this.children; }
  getBoundingClientRect() { return this.at || { top: 100, bottom: 130, right: 600 }; }
  focus() { g.document.activeElement = this; }
  click() { this.dispatchEvent(new Event('click')); }
  toggled(newState) { for (const type of ['beforetoggle', 'toggle']) this.dispatchEvent(Object.assign(new Event(type), { newState })); }
  hidePopover() { this.toggled('closed'); }
  key(key) { const ev = Object.assign(new Event('keydown', { cancelable: true }), { key }); this.dispatchEvent(ev); return ev.defaultPrevented; }
}
const say = (t, ...v) => t.replace(/\{(\d)\}/g, (_, i) => v[i - 1]);
let els; let player; let clip; let kept; let tap;
const $ = (id) => (els[id] ||= new El());
const until = async (ok) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => { setTimeout(r, 5); }); assert.ok(ok()); };
const said = () => $('record-state').textContent;
const play = (seconds) => { for (let i = 0; i < seconds * 50; i++) tap(new Float32Array(1920).fill(0.5)); };
beforeEach(() => {
  els = {}; kept = { format: 'wav' }; tap = null;
  g.document = { createElement: () => new El(), activeElement: null };
  g.innerHeight = 800;
  const outer = new EventTarget();
  g.addEventListener = (...a) => outer.addEventListener(...a);
  g.removeEventListener = (...a) => outer.removeEventListener(...a);
  g.leaving = () => { const ev = new Event('beforeunload', { cancelable: true }); outer.dispatchEvent(ev); return ev.defaultPrevented; };
  player = { tap(f) { tap = f; return () => { tap = null; }; }, stream: () => 'the sound' };
  clip = g.WaveglassClip({ $, say, rate: 48000, channels: 2, player: () => player,
    board: { get: (k) => kept[k], set: (k, v) => { kept[k] = v; } }, facts: () => ({ freq: 99100000, mode: 'wfm', label: 'WFM' }) });
});

test('with nothing playing there is nothing to record; the format may be chosen', () => {
  player = null;
  clip.paint();
  assert.deepEqual([$('btn-record').disabled, $('btn-record-format').disabled, said()], [true, false, 'Listen first; R records what you hear, for as long as you like.']);
  clip.toggle();
  clip.finish();
  assert.equal(tap, null);
});
test('it records until it is ended, minutes later, and gives the file', async () => {
  assert.equal(said(), 'R records what you hear, for as long as you like.');
  $('btn-record').click();
  assert.deepEqual([$('btn-record').getAttribute('aria-pressed'), $('record-label').textContent, $('btn-record-format').disabled, g.leaving()], ['true', 'Stop recording', true, true]);
  play(75);
  assert.equal(said(), 'recording 1:15, 14.4 MB of WAV');
  $('btn-record').click();
  assert.equal($('btn-record').disabled, true, 'while the file is being closed');
  clip.toggle(); // R meanwhile starts nothing
  await until(() => !$('clip-link').classList.contains('hidden'));
  assert.equal($('clip-link').textContent, 'Save WAV (1:15, 14.4 MB)');
  assert.match($('clip-link').download, /^waveglass-99\.1000MHz-wfm-\d{8}T\d{6}\.wav$/);
  assert.equal(said(), '1:15 at 48 kHz, stereo, WFM at 99.1000 MHz');
  assert.deepEqual([g.leaving(), $('btn-record').disabled, $('record-label').textContent, $('oscilla-link').classList.contains('hidden')], [false, false, 'Record', false]);
  const first = $('clip-link').href;
  clip.toggle(); play(1); await clip.finish();
  assert.notEqual($('clip-link').href, first);
  await assert.rejects(fetch(first), 'the file before it is let go');
});
test('nothing received is nothing saved, and closing the card ends the recording', async () => {
  clip.toggle();
  $('clip-close').click();
  await until(() => said() === 'nothing was received; nothing saved');
  assert.deepEqual([$('clip-toast').classList.contains('hidden'), $('clip-link').classList.contains('hidden')], [true, true]);
});
test('a format that fails to open says so and records nothing', () => {
  const { FORMATS } = g.WaveglassRecorder;
  FORMATS.push({ id: 'bad', label: 'Bad', about: () => '', extension: 'x', offered: () => true, open({ stream }) { throw new Error(`no encoder for ${stream()}`); } });
  kept.format = 'bad';
  clip.toggle();
  FORMATS.pop();
  assert.deepEqual([said(), tap, $('clip-toast').classList.contains('hidden')], ['this format cannot be recorded here: no encoder for the sound', null, false]);
});
test('the arrow opens the formats under it, or over it where there is no room; keys walk them and a click chooses', () => {
  const menu = $('record-formats');
  menu.toggled('open');
  const at = () => g.document.activeElement.dataset.format;
  assert.deepEqual([$('btn-record-format').getAttribute('aria-expanded'), menu.style.left, menu.style.top, at()], ['true', '400px', '134px', 'wav']);
  assert.deepEqual(menu.children.map((b) => [b.dataset.format, b.getAttribute('aria-checked'), b.lastChild.textContent !== '']), [['wav', 'true', true], ['flac', 'false', true], ['wav-float', 'false', true]]);
  assert.equal(menu.key('ArrowDown'), true);
  assert.equal(at(), 'flac');
  menu.key('End'); menu.key('ArrowDown');
  assert.equal(at(), 'wav', 'round');
  menu.key('ArrowUp');
  assert.equal(at(), 'wav-float');
  menu.key('Home');
  assert.deepEqual([at(), menu.key('x')], ['wav', false]);
  menu.children[1].click();
  assert.deepEqual([kept.format, $('record-format').textContent, $('btn-record-format').getAttribute('aria-expanded')], ['flac', 'FLAC', 'false']);
  $('btn-record-format').at = { top: 700, bottom: 730, right: 100 };
  menu.toggled('open');
  assert.deepEqual([menu.style.left, menu.style.top, at()], ['8px', '546px', 'flac']);
});
