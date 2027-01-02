// The recorder's controls (src/clip.js), over elements a test can press. Run: node --test test/clip.test.mjs
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import '../src/flac.js';
import '../src/whole.js';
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
let els; let player; let clip; let kept; let tap; let next;
const $ = (id) => (els[id] ||= new El());
const until = async (ok) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => { setTimeout(r, 5); }); assert.ok(ok()); };
const said = () => { clip.paint(); return $('record-state').textContent; }; // the clock of the card does so four times a second
/** When the radio had made so many samples, by its clock. */
const at = (n) => 1e15 + (n * 1e6) / 48000;
const stands = (run = 7) => ({ head: { run, count: 0, first: next.at, at: at(next.at) }, samples: new Uint8Array(0) });
const play = (seconds) => { for (let i = 0; i < seconds * 50; i++) { tap(new Float32Array(1920).fill(0.5), next && { run: 7, count: 960, first: next.at, at: at(next.at + 960) }); if (next) next.at += 960; } };
/** Ends the recording, and the radio plays on. */
const stop = () => { const over = clip.finish(); play(1 / 50); return over; };
beforeEach(() => {
  els = {}; kept = { format: 'wav' }; tap = null; next = { at: 0 };
  g.document = { createElement: () => new El(), activeElement: null };
  g.innerHeight = 800;
  const outer = new EventTarget();
  g.addEventListener = (...a) => outer.addEventListener(...a);
  g.removeEventListener = (...a) => outer.removeEventListener(...a);
  g.leaving = () => { const ev = new Event('beforeunload', { cancelable: true }); outer.dispatchEvent(ev); return ev.defaultPrevented; };
  player = { again: async () => [stands()], newest: () => null, raw(f) { tap = f; return () => { tap = null; }; }, stream: () => 'the sound' };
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
  assert.equal(said(), 'recording 1:15, 14.4 MB of WAV · whole so far');
  $('btn-record').click();
  assert.equal($('btn-record').disabled, true, 'while the file is being closed');
  clip.toggle(); // R meanwhile starts nothing
  play(1 / 50);
  await until(() => !$('clip-link').classList.contains('hidden'));
  assert.equal($('clip-link').textContent, 'Save WAV (1:15, 14.4 MB)');
  assert.match($('clip-link').download, /^waveglass-99\.1000MHz-wfm-\d{8}T\d{6}\.wav$/);
  assert.equal(said(), '1:15 at 48 kHz, stereo, WFM at 99.1000 MHz · Exact: nothing was lost between the radio and this file');
  assert.deepEqual([g.leaving(), $('btn-record').disabled, $('record-label').textContent, $('oscilla-link').classList.contains('hidden')], [false, false, 'Record', false]);
  const first = $('clip-link').href;
  clip.toggle(); play(1); await stop();
  assert.notEqual($('clip-link').href, first);
  await assert.rejects(fetch(first), 'the file before it is let go');
});
test('exact is said of no recording with a gap: it says how many, and how long they are together', async () => {
  player.again = null;
  clip.toggle(); play(1);
  next.at += 24000; play(1);
  assert.match(said(), /· 1 gap, 0\.5 s missing$/);
  next.at += 38400; play(1);
  assert.equal(said(), 'recording 0:04, 826 kB of WAV · 2 gaps, 1.3 s missing');
  await stop();
  assert.equal(said(), '0:04 at 48 kHz, stereo, WFM at 99.1000 MHz · 2 gaps, 1.3 s missing · the end is not proven');
  player.again = async () => [stands()]; // one that answers, and has nothing of it any more
  next = { at: 0 }; clip.toggle(); play(1); next.at += 4800; play(1);
  for (const over = stop(); ;) { play(1 / 50); if (await Promise.race([over.then(() => true), new Promise((r) => { setTimeout(r, 20); })])) break; }
  assert.match(said(), /MHz · 1 gap, 0\.1 s missing$/);
});
test('an outage stands on the card while it lasts, and in the end of the recording', async () => {
  const real = performance.now.bind(performance);
  let more = 0;
  performance.now = () => real() + more;
  try {
    player.again = null;
    clip.toggle(); play(1);
    assert.match(said(), /whole so far$/);
    more = 12000;
    await until(() => /· nothing has come for 1\d s$/.test($('record-state').textContent)); // no block comes, and nobody paints
    const over = clip.finish();
    assert.equal($('record-state').textContent, 'the radio is asked whether the end is missing');
    await over;
    assert.match(said(), /^0:1\d at .* · 1 gap, 12\.\d s missing · the end is not proven$/);
  } finally { performance.now = real; }
});
test('a connection that dies is told in the card and in the file, and never called whole', async () => {
  const real = performance.now.bind(performance);
  let more = 0;
  performance.now = () => real() + more;
  try {
    for (const again of [() => Promise.reject(new Error('the connection ended')), () => new Promise(() => {})]) {
      player.again = again; next = { at: 0 };
      clip.toggle(); play(1);
      more += 30000;
      const over = clip.finish();
      more += 16000; // the radio is asked for a while, and says nothing
      await over;
      assert.match(said(), /^0:3\d at .* · 1 gap, 3\d\.\d s missing · the end is not proven$/);
      assert.doesNotMatch(said(), /Exact|whole/);
      const wav = new Uint8Array(await (await fetch($('clip-link').href)).arrayBuffer());
      const text = new TextDecoder('latin1').decode(wav);
      assert.ok(wav.length > 4 * 30 * 48000 && text.includes('cue ') && text.includes('adtl'), 'its length, and the mark on the gap');
    }
  } finally { performance.now = real; }
});
test('the gaps that are only counted are in the sum of the card', async () => {
  player.again = null;
  clip.toggle();
  for (let i = 0; i < g.WaveglassWhole.GAPS + 3; i++) { play(1 / 50); next.at += 1; }
  play(1 / 50);
  assert.match(said(), / · 10003 gaps, 0\.2 s missing$/);
  await stop();
});
test('an end that nobody can vouch for is never called exact, and one that the radio confirms is', async () => {
  const real = performance.now.bind(performance);
  let more = 0;
  performance.now = () => real() + more;
  try {
    player.again = () => new Promise(() => {});
    clip.toggle(); play(1);
    more += 200; // ten blocks were lost, and the listener presses Stop
    const over = clip.finish();
    let has = false;
    over.then(() => { has = true; });
    await clip.settled(20);
    assert.equal(has, false, 'whoever closes the radio waits no longer than it wants to');
    more += 16000;
    await over;
    assert.match(said(), /^0:01 at .* · the end is not proven$/);
    const wav = new TextDecoder('latin1').decode(await (await fetch($('clip-link').href)).arrayBuffer());
    assert.match(wav, /The end is not proven: the radio did not confirm/);
    next = { at: 0 };
    player.again = async () => [stands()];
    clip.toggle(); play(1);
    more += 200;
    const proven = clip.finish();
    await proven;
    assert.match(said(), /Exact: nothing was lost/);
    await clip.settled(1e6); // nothing is under way
  } finally { performance.now = real; }
});
test('a gap nobody can measure, and one too long to be written, are said as such', async () => {
  player.again = null;
  clip.toggle(); play(1);
  const other = (run, first, s = 1) => tap(new Float32Array(1920).fill(0.5), { run, count: 960, first, at: 1e15 + s * 1e6 });
  other(8, 0);
  assert.match(said(), /· 2 parts, for the radio was tuned, started or connected again, with 0\.01 s of silence between them$/);
  other(8, 960 + 10 * 48000, 2); // it claims ten seconds in none
  const day = Date.now;
  Date.now = () => day() + 3600e3; // the computer slept
  try { other(8, 960 + 3610 * 48000, 3602); } finally { Date.now = day; }
  assert.match(said(), /^recording 0:03, .* · 2 parts, .* · 2 gaps, 360\d\.\d s missing · 360\d\.\d s of it are too long for silence and left out of the file$/);
  await clip.finish();
});
test('what nobody knows the length of is said beside the gaps, and a block that the format refused leaves nothing proven', async () => {
  player.again = null;
  player.newest = () => ({ run: 6, count: 960, first: 0, at: at(960) }); // a block of another run just before, and the clock stood
  clip.toggle(); play(1);
  assert.match(said(), /· 1 gap, nobody knows how long$/);
  next.at += 24000; play(1);
  assert.match(said(), /· 2 gaps, 0\.5 s missing · of 1 of them nobody knows how long$/);
  await stop();
  player.newest = () => null;
  player.again = async () => [stands()];
  const { FORMATS } = g.WaveglassRecorder;
  let n = 0;
  FORMATS.push({ id: 'full', label: 'F', about: () => '', extension: 'x', whole: true, offered: () => true, open: () => ({ write() { n += 1; if (n === 2) throw new Error('full'); }, bytes: () => 5, close: async () => new Blob(['sound']) }) });
  kept.format = 'full'; next = { at: 0 };
  clip.toggle();
  play(1 / 50);
  assert.throws(() => play(1 / 50), /full/);
  next.at += 960;
  await stop();
  FORMATS.pop();
  assert.match(said(), /· it is not proven that nothing is missing$/);
});
test('numbers that the radio\'s clock does not bear out are told as not proven, while it records and after it', async () => {
  next = { at: 0 };
  clip.toggle();
  play(1 / 50);
  tap(new Float32Array(1920).fill(0.5), { run: 7, count: 960, first: 960, at: at(1920) + 300e3 }); // the number that is next, made later than it can have been
  next.at = 1920;
  assert.match(said(), /· it is not proven that nothing is missing$/);
  await stop();
  assert.match(said(), /· it is not proven that nothing is missing$/);
});
test('a lost piece is asked for again, also as the recording ends, and then it is whole', async () => {
  let gives;
  player.again = (piece) => new Promise((r) => { gives = () => r([...(piece.first === 48000 ? [{ head: { run: 7, count: 960, first: 48000, at: at(48960) }, samples: new Uint8Array(4 * 960) }] : []), stands()]); });
  clip.toggle(); play(1);
  next.at += 960; play(1);
  assert.match(said(), /^recording 0:02, .* of WAV · 0\.02 s asked for again$/);
  const over = clip.finish();
  gives(); gives = null; // where it ends
  assert.equal(said(), '0.02 s that were lost on the way are asked for again');
  for (let i = 0; i < 60 && !gives; i++) { play(3 / 50); await new Promise((r) => { setTimeout(r, 50); }); }
  assert.match(said(), /asked for again$/, 'and what plays meanwhile is no part of it');
  assert.equal(g.leaving(), true, 'there is no file yet: whoever leaves now would lose the recording');
  gives();
  await over;
  assert.match(said(), /^0:02 at .* · Exact: nothing was lost/);
  assert.equal(g.leaving(), false);
});
test('what a radio does not number, and what the browser encodes, is called neither exact nor whole', async () => {
  next = null;
  clip.toggle(); play(1);
  assert.match(said(), /· this radio does not say what else was lost$/);
  await clip.finish();
  assert.match(said(), /99\.1000 MHz · this radio does not say what else was lost$/);
  next = { at: 0 };
  g.WaveglassRecorder.FORMATS.push({ id: 'played', label: 'P', about: () => '', extension: 'x', offered: () => true, open: () => ({ write() {}, bytes: () => 5, close: async () => new Blob(['sound']) }) });
  kept.format = 'played';
  player.again = () => assert.fail('it is not asked for: the browser has encoded what was played');
  clip.toggle(); play(1); next.at += 48000; play(1);
  await stop();
  g.WaveglassRecorder.FORMATS.pop();
  assert.match(said(), /· 1 gap, 1\.0 s missing · as it was played$/);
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
