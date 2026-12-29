// Every band where a voice can be tuned in is heard. A voice made here is sent as that band is used, beside noise, and
// received by the page's own Worker program with the receiver, width, rate and dial the page takes for the band
// (test/voice-bands.mjs derives them, test/voice-air.mjs sends and judges). Proven for each: what is heard is what
// was said and stands far over the same receiver on noise alone; with the squelch on, noise is silent and the voice
// comes through; another receiver, or the dial a channel aside, does not pass. The judge refuses noise, silence, a
// carrier with nothing said and a hiss that comes and goes like speech. A band with sound and no case, or a case of
// a band that is gone, is refused (rule project.every-voice-band-is-heard).
// Run: node --test test/voice-bands.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { evaluate } from '../scripts/bands.mjs';
import { rng } from './air.mjs';
import { carrier, judged, LEAD, onAir, received, refusal, SENDS, spoken, SYLLABLE, WORDS } from './voice-air.mjs';
import { receive, sidebands, silentBands, unheard, voiceBands, voiceProfiles, voices } from './voice-bands.mjs';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const CASES = voiceBands();
const [OURS, PLANNED] = [CASES.filter((c) => c.mine), CASES.filter((c) => !c.mine)];
const ran = [];
const FAR = 20; // dB between a voice and the same receiver on noise alone
const say = ({ level, above, worst, pause }) => `${above.toFixed(1)} dB above the rest, the worst syllable ${worst.toFixed(1)}, the pause ${pause.toFixed(1)} under it, at ${level.toFixed(1)} dBFS`;

/** A case's own receiver; `parameters` as a reader would set them. */
const tuned = (one, parameters) => receive(one.profile, parameters);
const open = (one) => tuned(one, one.squelch === null ? {} : { squelch: 0 });
const hear = async (one, iq, how = one.how) => { const { sound, quality } = await received(how, one, iq); return { sound, quality, ...judged(sound) }; };
const alone = new Map();
/** Noise alone in an open receiver, once for all the bands that take the same one at the same rate. */
async function hiss(one) {
  const key = JSON.stringify([one.how, one.rate]);
  if (!alone.has(key)) alone.set(key, await hear(one, onAir(one), open(one)));
  return alone.get(key);
}
async function isHeard(one, iq) {
  const [voice, noise] = [await hear(one, iq), await hiss(one)];
  assert.equal(refusal(voice), '', `${one.id}: ${say(voice)}`);
  assert.match(refusal(noise), /^another sound/, `${one.id}, noise alone: ${say(noise)}`);
  assert.ok(voice.above - noise.above > FAR, `${one.id}: ${say(voice)}; noise alone ${say(noise)}`);
  return `${voice.above.toFixed(1)} dB, noise alone ${noise.above.toFixed(1)} dB`;
}

for (const one of [...OURS, ...voiceProfiles(CASES)]) {
  test(`${one.label}: a voice is heard, and only by its own receiver on its own frequency`, async (t) => {
    ran.push(one.id);
    const iq = onAir(one, { voice: spoken(one) });
    t.diagnostic(`${one.id}: ${one.mode}, ${one.how.values.width} Hz wide, ${one.offset / 1000} kHz from the centre at ${one.rate / 1e6} MS/s: ${await isHeard(one, iq)}`);
    const other = one.how.block === receive('am').block ? 'nfm' : 'am';
    const strange = await hear(one, iq, receive(other, { squelch: 0 }));
    assert.notEqual(refusal(strange), '', `${one.id} in ${other}: ${say(strange)}`);
    const aside = await hear({ ...one, offset: one.offset + one.occupied }, iq, open(one));
    assert.notEqual(refusal(aside), '', `${one.id}, ${one.occupied} Hz aside: ${say(aside)}`);
    if (one.squelch === null) return;
    const squelched = tuned(one, { squelch: one.squelch });
    const shut = await hear(one, onAir(one), squelched);
    assert.ok(shut.quality.open === false && shut.sound.every((v) => Math.abs(v) < 1e-3), `${one.id}: noise comes through a squelch of ${one.squelch} dB: ${say(shut)}`);
    const through = await hear(one, iq, squelched);
    assert.deepEqual([refusal(through), through.quality.open], ['', true], `${one.id}, squelch ${one.squelch} dB: ${say(through)}`);
  });
}

test('a voice is heard in every band of the frequency plan that says it is listened to', async (t) => {
  const alike = new Map();
  for (const one of PLANNED) {
    ran.push(one.id);
    // two bands with one receiver, distance, rate and dial beside the centre are one signal to the radio
    const key = JSON.stringify([one.how, one.sent, one.spacing, one.rate, one.offset]);
    alike.set(key, [...(alike.get(key) || []), one]);
  }
  for (const [one, ...rest] of alike.values()) {
    t.diagnostic(`${one.id} (${one.label})${rest.length ? ` and ${rest.length} alike` : ''}: ${one.mode}, ${one.offset / 1000} kHz from the centre at ${one.rate / 1e6} MS/s: ${await isHeard(one, onAir(one, { voice: spoken(one) }))}`);
  }
  t.diagnostic(`with nothing to hear, by their own record: ${[...new Set(silentBands().map((b) => b.label))].join(', ')}`);
});

// ---- the judge ----------------------------------------------------------------------------------------
/** The words as a loudspeaker plays them: `make(hz, i)` is a tone's sample, `gain(loud)` how loud a syllable is. */
function played({ words = WORDS, make = (hz, i) => Math.sin((2 * Math.PI * hz * i) / 48000), gain = (loud) => loud } = {}) {
  const sound = new Float32Array(1.25 * 48000);
  words.forEach(({ loud, tones }, nth) => {
    for (let i = 0; i < SYLLABLE * 48000; i++) sound[Math.round((LEAD + nth * SYLLABLE) * 48000) + i] = 0.3 * gain(loud) * tones.reduce((sum, [hz, share]) => sum + share * make(hz, i), 0);
  });
  return sound;
}
test('the judge takes the voice, and refuses silence, a steady noise, a hiss that comes and goes, and another voice', () => {
  const said = (what) => refusal(judged(played(what)));
  assert.equal(said(), '');
  assert.match(refusal(judged(new Float32Array(60000))), /^silence: -120\.0 dBFS/);
  const { g } = rng(7);
  assert.match(refusal(judged(Float32Array.from({ length: 60000 }, () => 0.1 * g()))), /^another sound/);
  assert.match(said({ make: () => g() }), /^another sound/, 'a hiss as loud as speech, syllable by syllable');
  assert.match(said({ words: WORDS.map(({ loud, tones }) => ({ loud, tones: tones.map(([hz, share]) => [hz + 100, share]) })) }), /^another sound/);
  const swallowed = played();
  const from = Math.round((LEAD + 4 * SYLLABLE) * 48000);
  for (let i = 0; i < SYLLABLE * 48000; i++) swallowed[from + i] = 0.03 * g();
  assert.match(refusal(judged(swallowed)), /^a syllable is missing/, 'its softest one is only noise');
  const hum = played();
  for (let i = 0; i < SYLLABLE * 48000; i++) hum[Math.round((LEAD + 2 * SYLLABLE) * 48000) + i] = 0.1 * Math.sin((2 * Math.PI * 50 * i) / 48000);
  assert.match(refusal(judged(hum)), /^no pause/);
});
test('nothing on the air, and a carrier with nothing said on it, are no voice in any receiver', async () => {
  const each = new Map([...OURS, ...voiceProfiles(CASES)].map((c) => [c.profile, c]));
  for (const one of each.values()) {
    const nothing = await hear(one, onAir(one, { quiet: true }), open(one));
    assert.notEqual(refusal(nothing), '', `${one.id}, nothing on the air: ${say(nothing)}`);
    const bare = await hear(one, onAir(one, { voice: spoken(one, carrier) }), open(one));
    assert.notEqual(refusal(bare), '', `${one.id}, a bare carrier: ${say(bare)}`);
  }
});

test('a receiver agrees with the signals the knowledge base has at the dial', () => {
  const told = CASES.filter((c) => c.known.length);
  assert.deepEqual(told.filter((c) => !c.known.includes(c.modulation)).map((c) => `${c.id}: ${c.modulation}, and what is known there is ${c.known}`), []);
  assert.ok(OURS.filter((c) => c.known.length).length > OURS.length / 2, 'and it knows most bands');
});
test('the same bands feed a suite on a real radio, which loads no browser and no wasm for them', () => {
  const list = voices();
  assert.deepEqual(Object.keys(list), OURS.filter((c) => c.squelch !== null).map((c) => c.id));
  for (const [id, [name, bands]] of Object.entries(list)) {
    const { listen, from, to, how } = CASES.find((c) => c.id === id);
    const { [name]: its } = bands;
    assert.ok(from <= its.from && its.to <= to && its.from < its.to && its.width > 0, `${id}: ${JSON.stringify(its)}`);
    assert.equal((listen - its.from) % its.step, 0, `${id}: the dial stands on its raster`);
    assert.deepEqual(receive(its.receivers[0].profile).block, how.block);
    assert.ok(its.receivers[0].parameters.squelch > 0);
  }
  assert.ok(Object.values(sidebands()).every((b) => b.from < b.to && b.receivers.length === 2) && Object.keys(sidebands()).length > 0);
  const { stdout } = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(new URL('voice-bands.mjs', import.meta.url).href)}); console.log(typeof WaveglassDsp, typeof window)`], { encoding: 'utf8' });
  assert.equal(stdout, 'undefined undefined\n');
});

// ---- the gate -----------------------------------------------------------------------------------------
const made = mkdtempSync(join(tmpdir(), 'waveglass-voice-'));
after(() => rmSync(made, { recursive: true }));
test('every band of bands/ and of the frequency plan that gives sound was heard above, and nothing else', async () => {
  const { modules, findings } = await evaluate(ROOT);
  assert.deepEqual(findings, []);
  const theirs = new Set(voiceProfiles(CASES).map((c) => c.id));
  assert.deepEqual(unheard(modules, ran.filter((id) => !theirs.has(id))), []);
});
test('a new band with sound is refused until it is heard, and so is a case whose band is gone', async () => {
  cpSync(join(ROOT, 'bands'), join(made, 'bands'), { recursive: true });
  const heard = CASES.map((c) => c.id);
  const now = async () => { const { modules, findings } = await evaluate(made); assert.deepEqual(findings, []); return unheard(modules, heard); };
  assert.deepEqual(await now(), []);
  const [{ id: first }] = OURS;
  writeFileSync(join(made, 'bands/invented.rhai'), '#{ label: "Invented", mhz: 300.0, mode: "am" }');
  rmSync(join(made, `bands/${first}.rhai`));
  const wrong = await now();
  assert.ok(wrong.includes('invented: a band with sound that no case hears') && wrong.includes(`${first}: a case of a band that is gone or has no sound`), wrong.join('\n'));
  writeFileSync(join(made, 'bands/invented.rhai'), '#{ label: "Invented", mhz: 300.0, mode: "waveglass.profile.analysis.spectrum" }');
  assert.ok(!(await now()).some((w) => w.startsWith('invented')), 'one with nothing to hear needs none');
});
test('a receiver nobody here can send for is said, never passed over', () => {
  assert.throws(() => spoken({ ...OURS[0], id: 'invented', sent: { how: { block: 'waveglass.block.receiver.new' } } }), /^Error: invented: nobody here can send for waveglass\.block\.receiver\.new$/);
  assert.throws(() => spoken({ ...OURS[0], id: 'invented', sent: undefined }), /^Error: invented: nobody here can send for it: neither the frequency plan nor the knowledge base has a voice at its dial$/);
  assert.deepEqual([...new Set([...CASES, ...voiceProfiles(CASES)].map((c) => c.sent.how.block))].sort(), Object.keys(SENDS).sort(), 'and no sender is left over');
});
