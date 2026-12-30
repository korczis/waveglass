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

/** The panel; `answer` is what the receiver says, `asked` what it was asked. */
function panel(answer) {
  const root = document.createElement('div');
  const asked = [];
  window.WaveglassRecording({ root, say, heard: (t) => t, protocol: (id) => ({ title: `T-${id}`, href: `https://x/${id}/` }),
    recorded: async (file, said, how) => { asked.push({ bytes: file.size, ...said }); return answer(said, how); }, order: (values) => Object.entries(values).map(([k, v]) => [k, String(v)]) });
  const form = root.querySelector('fieldset');
  const out = root.querySelector('[data-out]');
  const reads = root.querySelector('[data-reads]');
  return { asked, form, out, reads, async choose(file, fields = {}) {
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
