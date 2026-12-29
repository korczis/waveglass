// The bands where a voice can be tuned in, derived from the shipped records: every module a frequency leads to
// (server/modules.json: the bands of bands/*.rhai, then the uses of the frequency plan) that says it is heard,
// with the receiver, the width, the rate, the centre and the dial the page takes for it. No band is named here.
// How a band is sent is said by others than its record: the frequency plan's use at the dial (allocations/uses.rhai),
// and the signals of the knowledge base, so a record with a wrong receiver is not sent what that receiver likes.
// It reads files and starts nothing: no browser and no wasm, so a suite on a radio's own machine can import it.
//
//   voiceBands(modules)        one case a band; `mine` marks those of bands/
//   voiceProfiles(cases)       a case for each receiver that gives sound and that no band takes (the sidebands)
//   silentBands(modules)       the bands with nothing to hear, by their own record
//   voices(cases), sidebands()  the same bands as a suite on a real radio takes them: names to { from, to, step, width, receivers }
//   unheard(modules, heard)    what is wrong with a list of cases: a band without one, a case without a band
import { readFileSync } from 'node:fs';
import '../src/bands.js';
import '../src/profiles.js';
import '../src/band-list.js';
import '../src/allocations.js';
import '../src/pan.js';
import { onTheAir } from '../scripts/knowledge.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const json = (f) => JSON.parse(read(f));
const { edges, reach, opens } = globalThis.WaveglassBandList;
const { ask, modulated, NEAR } = globalThis.WaveglassAllocations;
const { placed, centred } = globalThis.WaveglassPan;
const kinds = globalThis.WaveglassProfiles.of(json('server/profiles.json').registry.profiles);
/** Every module of the page, as shipped. */
export const MODULES = json('server/modules.json').modules;
const PLAN = json('server/allocations/cz.json');
const KNOWN = onTheAir(json('server/knowledge.json'));
/** A dongle first; what lies under its range is received by the other radio of the tests' records. */
const RADIOS = ['rtlsdr', 'hackrf'].map((id) => json(`drivers/${id}.json`));
/** How far beside a station outside the view its new centre stands: the page's own number. */
const BESIDE = Number(/const RECENTRE = (\d+);/.exec(read('src/app.js'))[1]);

const planned = (band) => band.use !== undefined;
/** How far apart the stations of a band stand, Hz: its channels, or its tuning step where it has none. */
function spacing({ plan, step }) {
  const at = plan.map((c) => Math.round(c.mhz * 1e6)).sort((a, b) => a - b);
  return at.length > 1 ? Math.min(...at.slice(1).map((hz, i) => hz - at[i])) : step;
}
/** The greatest rate of a radio that is no more than the band asks for, as src/app.js chooses it. */
const rateFor = (rates, rate) => Math.max(...rates.filter((r) => r <= rate), Math.min(...rates));

/** What a mode is received with when a reader has set `parameters` of it. */
export const receive = (mode, parameters) => kinds.how({ mode, parameters });
/** What the receiver of a mode is built from, and what a signal for it occupies. `squelch`: dB, null where it has none. */
function receiver(mode) {
  const { id, presentation: { occupied, dc_guard: guard } } = kinds.get(mode);
  const how = kinds.how({ mode });
  // a reader who turns on a squelch that comes turned off gets the number of the receiver built alike
  const squelch = 'squelch' in how.values ? how.values.squelch || kinds.how({ mode: kinds.kin(id) }).values.squelch : null;
  return { mode, profile: id, how, squelch, occupied, guard };
}

/** The modulations a voice may have, by the receiver's block, in the words of the knowledge base. */
const VOICED = { 'waveglass.block.receiver.fm-voice': 'fm', 'waveglass.block.receiver.fm-broadcast': 'fm', 'waveglass.block.receiver.am-voice': 'am-dsb' };
/** Those of them that the signals known at `hz` have; none where no voice is known there. */
const known = (hz) => [...new Set(Object.values(VOICED))].filter((id) => modulated(KNOWN, hz, NEAR).includes(id));

/** What a voice at `hz` is sent for: the receiver the frequency plan has for the use there, else the one of the
 *  modulation the knowledge base has; undefined where neither knows a voice. */
function sentAt(hz) {
  const use = ask(PLAN, hz, NEAR).uses.map((u) => PLAN.uses[u.id]).find((u) => u.heard && u.heard[0] <= hz && hz <= u.heard[1]);
  const mode = use ? use.mode : { fm: 'nfm', 'am-dsb': 'am' }[known(hz)[0]];
  return mode && receiver(mode);
}

export function voiceBands(modules = MODULES) {
  return modules.filter((b) => b.audible).map((band) => {
    const radio = RADIOS.find((r) => reach(band, [r.freq.min, r.freq.max]) === 'all') || RADIOS.at(-1);
    const [lo, hi] = [radio.freq.min, radio.freq.max];
    const rate = rateFor(radio.rates, band.rate);
    const its = receiver(band.mode);
    const { freq: centre, listen: start } = opens(band, [lo, hi]);
    // where the dial starts; else the channel nearest to the centre; else the centre itself, which the page then moves aside
    const near = band.plan.map((c) => Math.round(c.mhz * 1e6)).sort((a, b) => Math.abs(a - centre) - Math.abs(b - centre))[0];
    const listen = start || near || centre;
    const freq = start ? placed({ freq: centre, listen, rate, lo, hi }) : centred({ listen, freq: centre, rate, guard: its.guard, beside: BESIDE, lo, hi });
    return { id: band.id, label: band.label, mine: !planned(band), ...edges(band), parts: band.parts, channels: band.plan.map((c) => Math.round(c.mhz * 1e6)), step: band.step, spacing: spacing(band),
      rate, freq, listen, offset: listen - freq, ...its, sent: sentAt(listen), modulation: VOICED[its.how.block], known: known(listen) };
  });
}

export function voiceProfiles(cases) {
  const taken = new Set(cases.map((c) => c.profile));
  const [{ rates }] = RADIOS;
  return kinds.list.filter((p) => kinds.hears(p.id) && !taken.has(p.id)).map((p) => {
    const its = receiver(p.id);
    return { id: p.id, label: p.label, step: p.presentation.step, spacing: p.presentation.step, rate: Math.max(...rates), offset: its.guard, ...its, sent: its };
  });
}

const inside = ({ from, to }) => (hz) => from * 1e6 <= hz && hz <= to * 1e6;
/** One step for each case with a squelch: the channels of the part of the band its dial starts in, and what to receive
 *  them with. An AM voice is looked for too where the knowledge base has one. Frequencies and widths are in Hz. */
export const voices = (cases = voiceBands().filter((c) => c.mine)) => Object.fromEntries(cases.filter((c) => c.squelch !== null).map((c) => {
  const part = c.parts.find((p) => inside(p)(c.listen));
  const channels = c.channels.filter(inside(part));
  // channels that stand side by side are the raster; a few frequencies with a name are not
  const raster = channels.length > 1 && c.spacing <= 2 * c.occupied;
  const [from, to, step] = raster ? [Math.min(...channels), Math.max(...channels), c.spacing] : [Math.round(part.from * 1e6), Math.round(part.to * 1e6) - c.step, c.step];
  const own = { profile: c.profile, parameters: { squelch: c.squelch } };
  const others = c.known.includes('am-dsb') && c.modulation !== 'am-dsb' ? [{ mode: 'am' }] : [];
  return [c.id, [c.label, { [c.label]: { from, to, step, width: c.occupied, receivers: [own, ...others] } }]];
}));
/** The parts of the bands that their records give to sidebands, for the receivers no band is opened with. They have no squelch. */
export const sidebands = (cases = voiceBands()) => Object.fromEntries(cases.flatMap((c) => c.parts.filter((p) => /\bSSB\b/.test(p.name)).map((p) => [c.label, {
  from: Math.round(p.from * 1e6), to: Math.round(p.to * 1e6), step: kinds.get('usb').presentation.step, width: kinds.get('usb').presentation.occupied, receivers: ['usb', 'lsb'].map((mode) => ({ mode })) }])));

export const silentBands = (modules = MODULES) => modules.filter((b) => !b.audible).map(({ id, label, mode }) => ({ id, label, why: kinds.get(mode).label }));

/** `heard`: the ids of the cases that ran. */
export function unheard(modules, heard) {
  const has = new Set(voiceBands(modules).map((c) => c.id));
  return [...[...has].filter((id) => !heard.includes(id)).map((id) => `${id}: a band with sound that no case hears`),
    ...heard.filter((id) => !has.has(id)).map((id) => `${id}: a case of a band that is gone or has no sound`)];
}
