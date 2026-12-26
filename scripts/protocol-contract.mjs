// What a device protocol must be beyond its schema (ADR 0009), and what a complete one carries.
// scripts/protocols.mjs refuses a record by it. Decoding itself is the host's (native/rhai/protocol/).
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
import '../src/devices.js';

export const OWNS = { modulation: ['radio'], coding: ['line'], framing: ['frame', 'checks'] };

/** Whether a length could be read as either of two times of the line. */
const meet = (a, b, t) => a * (1 + t) >= b * (1 - t) && b * (1 + t) >= a * (1 - t);

/** How many values a field has that is no number of plain bits: symbols of three states, or one of a list. */
const choices = (f) => (f.digits ? (Math.max(...f.digits) + 1) ** (f.bits / 2) : f.of ? f.of.length : 0);
/** The lowest and the highest number the bits of a named field can be. */
export function span(f) {
  const n = choices(f) || (f.bcd ? 10 ** (f.bits / 4) : 2 ** f.bits);
  if (f.bcd && f.magnitude) return [1 - 0.8 * n, 0.8 * n - 1]; // its sign takes the highest bit of the first digit
  return f.signed ? [-n / 2, n / 2 - 1] : f.magnitude ? [1 - n / 2, n / 2 - 1] : [0, n - 1];
}

/** What is wrong with a field of symbols, each two bits of the frame (`line.open`). */
function symbols(f, open, from, at) {
  if (!f.digits && !f.tristate) return [];
  const known = (f.digits || []).filter((d) => d >= 0);
  const plain = ['tristate', 'of', 'signed', 'magnitude', 'bcd', 'little', 'flip', 'fahrenheit', 'fixed', 'check', 'spare'].filter((k) => f.digits && k in f);
  return [...(open ? [] : [`${at} is of symbols: the line says in open which two bits an open pin is`]),
    ...(f.bits % 2 || from % 2 ? [`${at}: a symbol is two bits, and begins at an even one`] : []),
    ...(plain.length ? [`${at} is of symbols, so it has no ${plain.join(', no ')}`] : []),
    ...(f.digits && (known.length < 2 || [...known].sort().some((d, i) => d !== i)) ? [`${at}: its digits are 0 and 1, or 0, 1 and 2, each for one state`] : [])];
}

/** The fields that name what the device says, each with a meaning and once. */
function named(r, kinds, more = () => []) {
  const out = [];
  const seen = new Set();
  r.fields.forEach((f, i) => {
    const at = `fields[${i}]`;
    const silent = ['check', 'spare', 'of'].find((k) => k in f && !(k === 'of' && 'name' in f));
    if (f.only && (Object.keys(f).some((k) => !['name', 'bits', 'only'].includes(k)) || !f.name || f.only.some((v) => v >= 2 ** f.bits))) out.push(`${at} is only one of its numbers: it has a name, bits and numbers that fit them`);
    if (silent) {
      if (Object.keys(f).some((k) => !['bits', silent].includes(k))) out.push(`${at} is ${{ check: 'the check', spare: 'spare', of: 'one of its numbers' }[silent]}: it has bits and nothing else`);
    }
    if (f.of && f.of.some((v) => v >= 2 ** f.bits)) out.push(`${at}: not every number of it fits its ${f.bits} bits`);
    if (silent) return;
    if (f.of && ['signed', 'magnitude', 'bcd', 'lsb', 'little', 'absent'].some((k) => k in f)) out.push(`${at} is one of a list: its bits are compared as they stand`);
    if (f.little && (f.lsb || f.bcd)) out.push(`${at} has one order of bits at most`);
    if ((f.little && f.bits % 8) || (f.bcd && f.bits % 4)) out.push(`${at}: ${f.bits} bits are no whole ${f.bcd ? 'digits' : 'bytes'}`);
    if (f.fahrenheit && !f.scale) out.push(`${at}: degrees Fahrenheit need a scale`);
    if (f.flip && f.bits !== 1 && choices(f) !== 2) out.push(`${at}: only a single bit is turned over`);
    if (f.signed && f.magnitude) out.push(`${at} has two ways to be negative`);
    if ('absent' in f && f.absent >= 2 ** f.bits) out.push(`${at}: absent does not fit its ${f.bits} bits`);
    if ('fixed' in f) {
      if ('name' in f || f.fixed >= 2 ** f.bits) out.push(`${at} is fixed: it has no name and fits its ${f.bits} bits`);
      return;
    }
    const kind = kinds[f.name];
    if (!kind) { out.push(`${at} is named ${f.name}, which server/kinds.json does not know: ${Object.keys(kinds).join(', ')}`); return; }
    if (seen.has(f.name)) out.push(`${at} names ${f.name} again`);
    seen.add(f.name);
    out.push(...more(f, kind, at));
  });
  return out;
}

const KEYED = {
  ook: { says: ['line', 'frame', 'checks'], example: 'raw', wrong: bursts },
  'mode-s': { says: [], example: 'frames', wrong: (r, kinds) => [
    ...named(r, kinds, (f, kind, at) => ('bits' in f ? [`${at} has a width: the standard places the fields of Mode S`] : [])),
    ...r.example.frames.filter((x) => !/^[0-9a-f]{28}$/.test(x)).map((x) => `${x} is no frame of 14 bytes in hexadecimal`)] },
};

export function wrong(r, kinds) {
  const k = KEYED[r.radio.kind];
  const out = [
    ...k.says.filter((x) => !(x in r)).map((x) => `${x} is missing`),
    ...KEYED.ook.says.filter((x) => x in r && !k.says.includes(x)).map((x) => `${x} is not for ${r.radio.kind} to say`),
    ...(k.example in r.example ? [] : [`example.${k.example} is missing`]),
  ];
  return out.length ? out : k.wrong(r, kinds);
}

const bitsOf = (n, wide) => n.toString(2).padStart(wide, '0');
const cellsOf = (line, bits) => (line.code === 'nrz' ? bits : bits.replace(/./g, (b) => ((b === '1') === (line.first !== 'gap') ? '10' : '01')));
/** Whether cells say the same over and over, at most four at a time: a preamble, not its end. */
const periodic = (cells) => [1, 2, 3, 4].some((p) => [...cells].every((c, i) => i < p || c === cells[i - p]));
/** The most zeros a row of a record can have one after another: what is not constant may be a zero. */
const quiet = ({ frame, fields }) => Math.max(...(bitsOf(frame.after[1], frame.after[0]) + fields.map((f) => ('fixed' in f ? bitsOf(f.fixed, f.bits) : '0'.repeat(f.bits))).join(''))
  .split('1').map((zeros) => zeros.length));

/** What a line says of its coding: pairs of a pulse and a gap, or cells of one length. */
function lined(r) {
  const cells = 'code' in r.line;
  const [needs, may] = cells ? [['cell', 'gap'], r.line.code === 'manchester' ? ['first'] : []] : [['zero', 'one'], ['mark', 'unit', 'first', 'complement', 'open']];
  const what = cells ? r.line.code : 'a line of pairs';
  const out = [...needs.filter((k) => !(k in r.line)).map((k) => `${what} needs line.${k}`),
    ...Object.keys(r.line).filter((k) => !['code', 'tolerance', ...needs, ...may].includes(k)).map((k) => `${what} has no line.${k}`)];
  if (r.line.complement) {
    if (!('mark' in r.line) || r.line.first === 'gap') out.push('a line of bits and complements has a mark, and its pulses first');
    for (const k of ['lead', 'tail']) if (k in r.frame) out.push(`a line of bits and complements has no frame.${k}`);
  }
  if (!cells) return [...out, ...('after' in r.frame ? ['frame.after is for a coding of cells: pairs have a mark or a lead'] : [])];
  if (!('after' in r.frame)) out.push(`${what} needs frame.after: the bits right before the frame`);
  else if (r.frame.after[0] < 12 || r.frame.after[0] > 32 || r.frame.after[1] < 1 || r.frame.after[1] >= 2 ** r.frame.after[0]) out.push('frame.after is 12 to 32 bits, one of them a one, and the number they are');
  else if (periodic(cellsOf(r.line, bitsOf(r.frame.after[1], r.frame.after[0])))) out.push('frame.after only repeats itself, as every preamble does: take in the bits that end it');
  for (const k of ['lead', 'tail']) if (k in r.frame) out.push(`${what} has no frame.${k}`);
  if (out.length) return out;
  const gap = Math.round(r.line.gap / r.line.cell);
  const least = r.line.code === 'nrz' ? Math.min(64, quiet(r) + 1) : 3;
  if (gap > 64 || gap < least) out.push(`line.gap is ${least} to 64 cells: the silence between two rows, longer than any in one`);
  if (!r.checks.some((c) => c.kind !== 'agree')) out.push(`${what} has no mark that ends a row: only a check in the frame proves one`);
  return out;
}

function bursts(r, kinds) {
  const out = r.fields.flatMap((f, i) => ('bits' in f ? [] : [`fields[${i}].bits is missing`]));
  if (out.length) return out;
  const bits = r.fields.reduce((n, f) => n + f.bits, 0);
  if (bits !== r.frame.bits) out.push(`the fields hold ${bits} bits, the frame ${r.frame.bits}`);
  out.push(...lined(r));
  if (out.length) return out;
  const pairs = ['zero', 'one', 'mark'].filter((k) => k in r.line);
  pairs.forEach((a, i) => pairs.slice(i + 1).forEach((b) => {
    if (r.line[a].every((x, k) => meet(x, r.line[b][k], r.line.tolerance))) out.push(`${a} and ${b} cannot be told apart at a tolerance of ${r.line.tolerance}`);
  }));
  const bare = !r.line.code && !('mark' in r.line);
  if (bare && (r.frame.repeats > 1 || r.line.first === 'gap')) out.push('without a mark a frame is one row, its pulse first');
  if (bare && r.line.zero[0] === r.line.one[0]) out.push('without a mark a bit is told by its pulse: the last gap is lost in the silence');
  if (r.frame.lead && ('mark' in r.line || r.frame.lead[0] > r.frame.lead[1])) out.push('frame.lead is the fewest and the most ones before a row without a mark');
  const first = r.fields[0];
  if (r.frame.lead && !(first.fixed < 2 ** (first.bits - 1))) out.push('after frame.lead comes a constant that begins with a zero: that is where the ones end');
  if (r.frame.tail && !r.checks.some((c) => c.kind !== 'agree')) out.push('frame.tail takes rows of other lengths: only a sum in the frame makes that safe');
  let from = 0;
  r.fields.forEach((f, i) => { out.push(...symbols(f, r.line.open, from, `fields[${i}]`)); from += f.bits; });
  out.push(...summed(r, bits));
  const sums = r.checks.reduce((n, c) => n + (c.kind === 'agree' ? 0 : c.width), 0);
  if (sums < 8 && r.checks.some((c) => c.times < 3)) out.push('two equal rows prove a reading only beside a sum of 8 bits: ask for 3');
  for (const c of r.checks) if (c.times > r.frame.repeats) out.push(`${c.times} equal rows are asked for, ${r.frame.repeats} are sent`);
  out.push(...named(r, kinds, (f, kind, at) => ((kind.type === 'boolean') !== ((choices(f) || 2 ** f.bits) === 2) ? [`${at}: ${f.name} is a ${kind.type}, in ${f.bits} bits`] : [])));
  return out;
}

/** What proves a frame: rows that agree, or a sum in it that covers every bit that says something. */
function summed(r, bits) {
  const [crcs, places] = [r.checks.filter((c) => c.kind !== 'agree'), r.fields.filter((f) => f.check)];
  const out = [];
  for (const c of r.checks) {
    const [needs, may] = { crc: [['width', 'poly', 'init', 'over'], ['pad', 'xor', 'reflect', 'lsb', 'little']], sum: [['width', 'unit', 'over'], ['add', 'minus', 'lsb', 'little']], xor: [['width', 'over'], ['xor', 'lsb', 'little']],
      lfsr: [['width', 'gen', 'key', 'over'], ['last', 'xor', 'lsb', 'little']], parity: [['width', 'over'], ['odd']], agree: [['times'], []] }[c.kind];
    for (const k of needs) if (!(k in c)) out.push(`the check ${c.kind} needs ${k}`);
    for (const k of Object.keys(c)) if (k !== 'kind' && ![...needs, ...may].includes(k)) out.push(`the check ${c.kind} has no ${k}`);
  }
  if (crcs.length !== places.length) out.push(`${crcs.length} sums are stated and ${places.length} stand in the frame: one place for each`);
  if (out.length || !crcs.length) return out;
  crcs.forEach((c, i) => {
    const at = r.fields.slice(0, r.fields.indexOf(places[i])).reduce((n, f) => n + f.bits, 0);
    const [from, to] = [c.over[0], c.over[0] + c.over[1]];
    if (places[i].bits !== c.width) out.push(`the sum has ${c.width} bits, its place ${places[i].bits}`);
    for (const k of ['poly', 'init', 'xor', 'add', 'gen', 'key']) if (c[k] >= 2 ** c.width) out.push(`${k} does not fit ${c.width} bits`);
    if (!c.over[1]) out.push(`the check ${c.kind} covers no bit`);
    if (crcs.slice(0, i).some((x) => JSON.stringify(x) === JSON.stringify(c))) out.push(`the check ${c.kind} is stated twice: the second proves nothing`);
    if (c.kind === 'lfsr' && c.gen < 2 ** (c.width - 1)) out.push(`the generator of a digest has its highest bit of ${c.width} set, or its keys run out`);
    if (c.kind === 'parity' && c.width !== 1) out.push('a parity is one bit');
    if (c.kind !== 'parity' && c.width < 4) out.push(`the check ${c.kind} has 4 bits at least`);
    if (c.kind === 'xor' && c.over[1] % c.width) out.push(`the xor takes ${c.width} bits at a time, and covers ${c.over[1]}`);
    if (c.reflect && c.over[1] % 8) out.push('a reflected remainder is of whole bytes');
    if (c.little && (c.lsb || c.width % 8)) out.push('the lowest byte comes first in whole bytes, in one order');
    if (c.kind === 'sum' && c.over[1] % c.unit) out.push(`the sum adds ${c.unit} bits at a time, and covers ${c.over[1]}`);
    if (to > bits || (from < at + places[i].bits && to > at)) out.push('the sum covers itself, or bits the frame has not');
  });
  let at = 0;
  for (const f of r.fields) {
    if (f.name) for (let bit = at; bit < at + f.bits; bit += 1) if (!crcs.some((c) => bit >= c.over[0] && bit < c.over[0] + c.over[1])) { out.push(`${f.name} stands under no check`); break; }
    at += f.bits;
  }
  if (crcs.reduce((n, c) => n + c.width, 0) < 8 && !r.checks.some((x) => x.kind === 'agree')) out.push('a sum of fewer than 8 bits proves no lone row: ask for equal rows too');
  return out;
}

export function complete(id, r, kinds) {
  const range = (f) => Object.fromEntries(['min', 'max'].filter((k) => kinds[f.name] && k in kinds[f.name]).map((k) => [k, kinds[f.name][k]]));
  return { id, ...r, fields: r.fields.map((f) => ({ ...f, ...range(f) })) };
}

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
  const sent = host.call({ op: 'encode', record: r, values: r.example.values });
  if (sent.error) return [`the example does not encode: ${sent.error.message}`];
  if (sent.ok.raw !== r.example.raw) return [`the example's values make ${sent.ok.raw}, not ${r.example.raw}`];
  const [got] = host.call({ op: 'decode', records: [r], burst: { runs: sent.ok.runs } }).ok;
  if (!got) return ['the example is not read back'];
  if (got.raw !== r.example.raw) return [`the example is read as ${got.raw}`];
  const names = [...new Set([...Object.keys(r.example.values), ...Object.keys(got.values)])];
  return names.filter((k) => got.values[k] !== r.example.values[k]).map((k) => `the example's ${k} is read as ${got.values[k]}, not ${r.example.values[k]}`);
}
