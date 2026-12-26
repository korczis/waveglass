// What a listener may tell a mode (src/settings.js): its value in a tuning, the request, the words and
// the link, over the receiver's own list (src/modes.js). The controls themselves: test/e2e.cjs.
// Run: node --test test/settings.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

globalThis.window = globalThis;
await import('../src/modes.js');
await import('../src/settings.js');
await import('../src/demo.js');
const { value, update, text, takes, toUrl, fromUrl, drawn } = globalThis.WaveglassSettings;
const { wfm, nfm, usb } = globalThis.WaveglassModes;
const { validate, DEFAULTS } = globalThis.WaveglassDemo;
const of = (m, id) => m.settings.find((s) => s.id === id);

test('every setting of every mode has its words and starts at a value it takes', () => {
  for (const m of Object.values(globalThis.WaveglassModes)) {
    for (const s of m.settings) assert.ok(s.label && s.about && takes(s, s.default), `${m.label} ${s.id}`);
    assert.ok(!drawn(m).some((s) => s.id === 'width'), 'the width stands beside the dial');
  }
});
test('a setting is read from both forms of a tuning, and told in the one every server takes', () => {
  assert.deepEqual([value({ deemph: 75 }, of(wfm, 'deemphasis')), value({ blend: false }, of(wfm, 'blend')), value({}, of(nfm, 'deviation'))], [75, 0, 2500]);
  assert.equal(value({ deemph: 75, settings: { deemphasis: 50 } }, of(wfm, 'deemphasis')), 50);
  assert.deepEqual([update('stereo', 0), update('deemphasis', 75), update('audio', 2500)], [{ stereo: false }, { deemph: 75 }, { settings: { audio: 2500 } }]);
});
test('a value has its words', () => {
  assert.deepEqual([text(of(nfm, 'deviation'), 5000), text(of(nfm, 'audio'), 2500), text({ unit: 'Hz' }, 900), text({ unit: '' }, 0.35)], ['5 kHz', '2.5 kHz', '900 Hz', '0.35']);
});
test('a link carries the settings of its mode and no other, and a wrong number is left out', () => {
  const q = new URLSearchParams('s.audio=9&f=98');
  toUrl(q, { settings: { deviation: 5000, audio: 2500 } }, nfm);
  assert.equal(q.toString(), 'f=98&s.deviation=5000&s.audio=2500');
  assert.deepEqual(fromUrl(q, nfm), { settings: { deviation: 5000, audio: 2500 } });
  toUrl(q, { deemph: 75, blend: false }, wfm);
  assert.equal(q.toString(), 'f=98&de=75&st=1&hb=0');
  assert.deepEqual(fromUrl(q, wfm), { deemph: 75, stereo: true, blend: false });
  assert.deepEqual(fromUrl(new URLSearchParams('s.audio=99999&s.deviation=3'), nfm), {});
  assert.deepEqual(fromUrl(new URLSearchParams('de=50'), usb), {});
});
test('the radio in the page takes them as the server does, and keeps them while another mode is on', () => {
  const told = validate(DEFAULTS, { mode: 'nfm', settings: { deviation: 5000 } });
  assert.deepEqual(told.settings, { width: 12000, deviation: 5000, audio: 3000 });
  const back = validate(validate(told, { mode: 'wfm', settings: { stereo: 0 } }), { mode: 'nfm' });
  assert.deepEqual([back.settings.deviation, back.stereo], [5000, false]);
  assert.throws(() => validate(DEFAULTS, { settings: { audio: 1 } }), /the settings of wfm are width, deemphasis, stereo, blend, not audio/);
  assert.throws(() => validate(DEFAULTS, { mode: 'nfm', settings: { audio: 1 } }), /nfm does not take 1 for audio/);
  assert.throws(() => validate(DEFAULTS, { mode: 'cw' }), /mode must be one of am, lsb, nfm, usb, wfm/);
});
