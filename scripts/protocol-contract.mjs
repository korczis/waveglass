// What a device protocol must be beyond its schema (ADR 0009), and what a complete one carries.
// scripts/protocols.mjs refuses a record by it. The rules are native/rhai/record.rs, which a server asks too when it
// takes a protocol while it runs; what stands here is what only the build needs.
//
// How a carrier is keyed (`radio.kind`) decides who reads it and what a record has to say of it:
// on-off keyed bursts are read by the record's own timing, frame and checks; Mode S by algoglyph's
// receiver, whose timing and parity are the standard's, so its record gives whole frames instead.
//
//   wrong(record, kinds)          what is wrong with a record that meets the schema
//   complete(id, record, kinds)   with its id, and each field with its kind's range
//   proven(host, record)          what its own example says against it
//   span(field)                   the lowest and the highest number its bits can be, before scale and offset
//   OWNS                          which part of a record each folder of base/ may state
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/bands.js';
import '../src/devices.js';

export const OWNS = { modulation: ['radio'], coding: ['line'], framing: ['frame', 'checks'], panel: [] };

const root = resolve(fileURLToPath(import.meta.url), '../..');
const rules = await globalThis.WaveglassBands.interpreter(readFileSync(join(root, 'src/wasm/rhai.wasm')));
const asked = (q) => { const { ok, error } = rules.call(q); if (error) throw new Error(error.message); return ok; };
export const wrong = (record, kinds) => asked({ op: 'wrong', record, kinds });
/** The parts of a category's panel that a record can fill; null when it can fill none. */
export const usual = (panel, record, kinds) => asked({ op: 'usual', panel, fields: record.fields, kinds });


/** How many values a field has that is no number of plain bits: symbols of three states, or one of a list. */
const choices = (f) => (f.digits ? (Math.max(...f.digits) + 1) ** (f.bits / 2) : f.of ? f.of.length : 0);
/** The lowest and the highest number the bits of a named field can be. */
export function span(f) {
  const n = choices(f) || (f.bcd ? 10 ** (f.bits / 4) : 2 ** f.bits);
  if (f.bcd && f.magnitude) return [1 - 0.8 * n, 0.8 * n - 1]; // its sign takes the highest bit of the first digit
  return f.signed ? [-n / 2, n / 2 - 1] : f.magnitude ? [1 - n / 2, n / 2 - 1] : [0, n - 1];
}

export const complete = (id, r, kinds) => {
  const range = (f) => Object.fromEntries(['min', 'max'].filter((k) => kinds[f.name] && k in kinds[f.name]).map((k) => [k, kinds[f.name][k]]));
  return { id, ...r, fields: r.fields.map((f) => ({ ...range(f), ...f })) };
};

/** What the example is on the air: pulses and gaps by turns, in microseconds. */
export function runs(host, r) {
  if (r.radio.kind === 'ook') return host.call({ op: 'encode', record: r, values: r.example.values }).ok.runs;
  const out = [];
  let end = 0;
  r.example.frames.forEach((frame, k) => {
    const start = k * 10000; // one every ten milliseconds
    const bits = [...frame].flatMap((c) => [8, 4, 2, 1].map((b) => (parseInt(c, 16) & b ? 0 : 0.5)));
    // four pulses first, then half of each microsecond: its first half is a one, its second a zero
    for (const at of [0, 1, 3.5, 4.5, ...bits.map((late, i) => 8 + i + late)]) {
      if (out.length && start + at === end) out[out.length - 1] += 0.5; // two halves that touch are one pulse
      else { if (out.length) out.push(start + at - end); out.push(0.5); }
      end = start + at + 0.5;
    }
  });
  return out;
}

/** What the receiver of the page and the server hears of a record's example: its report. */
function heard(dsp, r) {
  const rate = 2000000;
  const { receiver, air } = globalThis.WaveglassDevices;
  const record = { ...r, example: { ...r.example, runs: runs(null, r) } };
  const rx = receiver(dsp, rate, [record]);
  const hz = r.radio.mhz * 1e6;
  let seed = 7;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const make = air([{ protocol: r.id, mhz: r.radio.mhz, dbfs: -20, every_s: 0.3 }], [record], rate, hz, random);
  for (let k = 1; k <= 8; k += 1) rx.feed(make(rate / 10, 0, -50), hz, 1000 + k / 10);
  const { devices } = rx.report();
  rx.free();
  return devices.sort((a, b) => a.device - b.device);
}

/** The example is the record's own proof: its values make its bits, and its bits its values. */
export function proven(host, r, dsp) {
  if (r.radio.kind === 'mode-s') {
    const devices = heard(dsp, r);
    const senders = [...new Set(r.example.frames.map((x) => x.slice(2, 8)))];
    if (devices.length !== senders.length) return [`${devices.length} of the example's ${senders.length} aircraft are heard`];
    const { id, ...values } = r.example.values;
    const got = { ...devices[0].values };
    return [...(parseInt(senders[0], 16) === id ? [] : [`the example's id is ${id}, its first frame's ${parseInt(senders[0], 16)}`]),
      ...[...new Set([...Object.keys(values), ...Object.keys(got)])].filter((k) => got[k] !== values[k])
        .map((k) => `the example's ${k} is read as ${got[k]}, not ${values[k]}`)];
  }
  return host.call({ op: 'proven', record: r }).ok;
}
