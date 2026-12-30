// The reading of a file under the devices heard (src/recording.js) in jsdom, over the receiver the
// page ships with. The same in a real browser, in its Worker: test/e2e.cjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<main></main>');
Object.assign(globalThis, { window, document: window.document });
await import('../src/panels/kit.js');
await import('../src/recording.js');

const say = (text, ...v) => text.replace(/\{(\d+)\}/g, (_, n) => v[n - 1]);
const settled = () => new Promise((done) => { setTimeout(done, 5); });

const order = (values) => Object.entries(values).map(([k, v]) => [k, String(v)]);
/** A form over a reading, as each band's panel makes one. */
function made(reading) {
  const root = document.createElement('div');
  const { destroy } = window.WaveglassRecording({ root, say, heard: (t) => t, protocol: (id) => ({ title: `T-${id}`, href: `https://x/${id}/` }), reading, order });
  return { root, destroy };
}
/** The panel; `answer` is what the receiver says, `asked` what it was asked. */
function panel(answer) {
  const asked = [];
  const reading = window.WaveglassReading({ recorded: async (file, said, how) => { asked.push({ bytes: file.size, ...said }); return answer(said, how); } });
  const { root, destroy } = made(reading);
  const form = root.querySelector('fieldset');
  const out = root.querySelector('[data-out]');
  const reads = root.querySelector('[data-reads]');
  return { root, destroy, reading, asked, form, out, reads, async choose(file, fields = {}) {
    for (const [k, v] of Object.entries(fields)) form.elements[k].value = v;
    Object.defineProperty(form.elements.file, 'files', { configurable: true, value: file ? [{ size: 3, ...file }] : [] });
    form.dispatchEvent(new window.Event('change'));
    await settled();
    return out.textContent;
  } };
}

test('a file is asked about with what is said of it, and its readings stand with their values', async () => {
  const p = panel(() => ({ status: 'valid', why: null, hz: 433920000, layers: ['iq'], report: { devices: [{ protocol: 'a', values: { humidity: 50 } }], unsure: [{ protocols: ['a', 'b'] }] } }));
  assert.equal(await p.choose(null), '', 'no file, no question');
  const text = await p.choose({ name: 'x.bin' }, { format: 'cu8', rate: '250', centre: '433.92' });
  assert.deepEqual(p.asked, [{ bytes: 3, name: 'x.bin', format: 'cu8', rate: 250000, centre: 433920000 }]);
  assert.match(text, /^It was readT-ahumidity50T-a \/ T-b433\.920 MHz · Read from samples/);
  assert.equal(p.out.querySelector('a').href, 'https://x/a/');
});

test('pulses are not called samples, and a claim is not called a reading', async () => {
  const open = { status: 'ambiguous', candidates: [{ protocol: 'a', status: 'valid', values: { button: 78 } }, { protocol: 'c', status: 'partial', values: {} }, { protocol: 'b', status: 'valid', values: { button: 4 } }], readings: [] };
  const both = panel(() => ({ status: 'ambiguous', why: null, layers: ['pulses'], heard: [open, open] }));
  assert.match(await both.choose({ name: 'a.sub' }), /does not say whichT-aT-bT-abutton78None of them is taken[^.]*\.Read from pulses another receiver measured/, 'one frame heard twice is shown once');
  const [first, second] = both.out.querySelectorAll('[data-open] button');
  second.click();
  assert.match(both.out.querySelector('[data-one]').textContent, /^T-bbutton4$/);
  assert.deepEqual([first, second].map((b) => b.getAttribute('aria-pressed')), ['false', 'true']);
  for (const [bits, says] of [[24, '24'], [null, '?']]) {
    const p = panel(() => ({ status: 'unsupported', why: 'only its word', layers: [], claimed: { protocol: 'Princeton', bits } }));
    assert.equal(await p.choose({ name: 'a.sub' }), `This cannot be read hereonly its wordThe file says: Princeton, ${says} bits.`);
    assert.equal(p.out.querySelector('[data-reading]'), null);
  }
});

test('a file of any length is asked about, a failure is said, and the last file chosen is the one shown', async () => {
  const p = panel(() => { throw new Error('the file could not be read'); });
  assert.match(await p.choose({ name: 'a', size: 2 ** 40 }), /wrongthe file could not be read/);
  assert.equal(p.asked[0].bytes, 2 ** 40);
  assert.ok(p.reads.classList.contains('hidden'));
  let late; let slow;
  const q = panel((said, how) => (said.name === 'slow' ? new Promise((done) => { late = done; slow = how; }) : { status: 'no_match' }));
  await q.choose({ name: 'slow' });
  assert.match(q.out.textContent, /Reading/);
  await q.choose({ name: 'quick' });
  assert.ok(slow.signal.aborted, 'nobody waits for the file before');
  late({ status: 'error', why: 'late' });
  await settled();
  assert.match(q.out.textContent, /^No device/);
});

test('it is shown how much is read, and the reading can be stopped', async () => {
  let how; let late;
  const p = panel((_, given) => { how = given; return new Promise((done) => { late = done; }); });
  await p.choose({ name: 'long' });
  const bar = p.reads.querySelector('[role=progressbar]');
  const is = () => [p.reads.classList.contains('hidden'), bar.getAttribute('aria-valuenow'), bar.firstElementChild.style.width, p.reads.querySelector('[data-share]').textContent];
  assert.deepEqual(is(), [false, '0', '0%', '0 % read']);
  how.shares(0.429);
  assert.deepEqual(is(), [false, '42', '42%', '42 % read']);
  p.reads.querySelector('[data-stop]').click();
  assert.ok(how.signal.aborted && p.reads.classList.contains('hidden'));
  how.shares(0.9);
  late({ status: 'valid' });
  await settled();
  assert.deepEqual([is()[1], p.out.textContent, p.out.dataset.status], ['42', 'Reading was stopped.', undefined]);
});

test('devices heard earlier stand with the others, and what has no room is counted', async () => {
  const device = (protocol) => ({ protocol, values: {} });
  const p = panel(() => ({ status: 'valid', layers: ['iq'], left_out: { devices: 7, unsure: 2 }, earlier: [device('gone')], report: { devices: [device('last')], unsure: [] } }));
  assert.match(await p.choose({ name: 'a.cu8' }), /^It was readT-lastT-goneDevices heard with no room for them here: 7More bursts that several protocols read, not listed: 2Read from samples/);
  const q = panel(() => ({ status: 'no_match', layers: ['pulses'], left_out: { bursts: 3 }, heard: [] }));
  assert.match(await q.choose({ name: 'a.sub' }), /Bursts with no room for them here: 3/);
});

test('after a reading was stopped the field is empty, so the same file can be chosen again', async () => {
  const p = panel(() => new Promise(() => {}));
  await p.choose({ name: 'long' });
  const emptied = [];
  Object.defineProperty(p.form.elements.file, 'value', { configurable: true, set: (v) => emptied.push(v) });
  p.reads.querySelector('[data-stop]').click();
  assert.deepEqual(emptied, ['']);
  // and nothing begins by itself when something else is said then
  Object.defineProperty(p.form.elements.file, 'files', { configurable: true, value: [] });
  p.form.elements.rate.dispatchEvent(new window.Event('change', { bubbles: true }));
  await settled();
  assert.equal(p.asked.length, 1);
});

test('after an error the field is empty too, and what is said next is said of the same file', async () => {
  for (const [answer, empties] of [[{ status: 'error', why: 'read it once more' }, 1], [{ status: 'unsupported', why: 'say the format' }, 0], [{ status: 'no_match' }, 0]]) {
    const p = panel(() => answer);
    const field = p.form.elements.file;
    let emptied = 0;
    Object.defineProperty(field, 'value', { configurable: true, set: () => { emptied += 1; Object.defineProperty(field, 'files', { configurable: true, value: [] }); } });
    await p.choose({ name: 'a.cu8' });
    assert.deepEqual([emptied, p.out.dataset.status], [empties, answer.status]);
    p.form.elements.rate.value = '250';
    p.form.elements.rate.dispatchEvent(new window.Event('change', { bubbles: true }));
    await settled();
    assert.deepEqual(p.asked.map((a) => [a.name, a.rate]), [['a.cu8', null], ['a.cu8', 250000]], answer.status);
  }
});

test('a panel made anew shows the reading that goes on, stops it, and shows its answer', async () => {
  const runs = [];
  const old = panel((said, how) => new Promise((done) => { runs.push({ said, how, done }); }));
  old.root.querySelector('details').open = true;
  old.root.querySelector('details').dispatchEvent(new window.Event('toggle'));
  await old.choose({ name: 'hours.cu8' }, { format: 'cu8', rate: '250', centre: '433.92' });
  runs[0].how.shares(0.3);
  old.destroy();
  const again = made(old.reading).root;
  const of = (root) => [root.querySelector('details').open, root.querySelector('[data-reads]').classList.contains('hidden'), root.querySelector('[data-share]').textContent,
    root.querySelector('[data-name]').textContent, root.querySelector('[data-out]').textContent, ...['format', 'rate', 'centre'].map((k) => root.querySelector('fieldset').elements[k].value)];
  assert.deepEqual(of(again), [true, false, '30 % read', 'hours.cu8', 'Reading…', 'cu8', '250', '433.92']);
  runs[0].how.shares(0.4);
  assert.deepEqual([of(again)[2], of(old.root)[2]], ['40 % read', '30 % read'], 'the one that is gone hears no more');
  // something else said of it reads the same file once more, and the first reading ends: never two
  again.querySelector('fieldset').elements.rate.value = '1000';
  again.querySelector('fieldset').elements.rate.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.deepEqual(runs.map((r) => [r.said.name, r.said.rate, r.how.signal.aborted]), [['hours.cu8', 250000, true], ['hours.cu8', 1000000, false]]);
  // a field that was emptied asks for nothing, and what is read goes on
  again.querySelector('fieldset').elements.file.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(runs.length, 2);
  runs[1].done({ status: 'no_match' });
  await settled();
  const later = made(old.reading).root;
  assert.deepEqual([of(later)[1], ...of(later).slice(3, 5), later.querySelector('[data-out]').dataset.status], [true, 'hours.cu8', 'No device of a known protocol in it', 'no_match']);
});

test('where no panel shows it, the page says that a file is read, stops it, and leads to its answer', async () => {
  const root = document.createElement('div');
  const runs = [];
  const reading = window.WaveglassReading({ recorded: (file, said, how) => new Promise((done) => { runs.push({ how, done }); }) });
  let at = null;
  let shown = 0;
  const { paint } = window.WaveglassRecordingNotice({ root, say, reading, where: () => at, show: () => { shown += 1; at = { ...at, open: true }; } });
  root.classList.add('hidden'); // as the page has it before there is a band
  const [stop, open] = root.querySelectorAll('button');
  const is = () => { paint(); return root.classList.contains('hidden') ? null : [root.querySelector('[data-text]').textContent, root.querySelector('[data-share]').textContent, !stop.classList.contains('hidden'), !open.classList.contains('hidden')]; };
  assert.equal(is(), null, 'there is no band yet');
  at = { open: true, can: true, band: 'ISM' };
  reading.open(true);
  reading.open(true); // said again, it is no change
  assert.equal(is(), null, 'nothing was read');
  reading.read({ name: 'a.cu8' }, {});
  assert.equal(is(), null, 'the panel shows it');
  at = { open: false, can: false, band: 'Air' };
  runs[0].how.shares(0.129);
  assert.deepEqual(is(), ['The recording a.cu8 is being read', '12 % read', true, false]);
  stop.click();
  assert.deepEqual([is(), runs[0].how.signal.aborted], [null, true]);
  reading.read({ name: 'b.cu8' }, {});
  runs[1].done({ status: 'no_match' });
  await settled();
  const says = 'The recording b.cu8 is read. Its answer stands in the Devices tab of the band ISM.';
  assert.deepEqual(is(), [says, '', false, false], 'this band has no such tab');
  at = { open: false, can: true, band: 'ISM' };
  assert.deepEqual(is(), [says, '', false, true]);
  // the tab is open and the form in it is shut: the answer is still not before the reader
  reading.open(false);
  at.open = true;
  assert.deepEqual(is(), [says, '', false, true]);
  open.click();
  assert.deepEqual([shown, reading.now().open, is()], [1, true, null]);
  at.open = false;
  assert.equal(is(), null, 'an answer that was seen is not told again');
});
