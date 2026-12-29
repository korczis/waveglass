// The device protocols (ADR 0009). The cases below are generated from the records: a protocol added
// to protocols/ is held to all of them without a line written here. Then the rules of a record and
// the build that refuses one that breaks them.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/bands.js';
import { proven, runs, span, wrong } from '../scripts/protocol-contract.mjs';
import { keyed, proves } from '../scripts/protocol-air.mjs';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const json = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const host = await globalThis.WaveglassBands.interpreter(readFileSync(join(root, 'src/wasm/rhai.wasm')));
const { exports: dsp } = await WebAssembly.instantiate(await WebAssembly.compile(readFileSync(join(root, 'src/wasm/agdsp.wasm'))), {});
const { protocols } = json('server/protocols.json');
const { kinds } = json('server/kinds.json');
let failed = 0;
let held = 0;
const check = (name, fn) => {
  try { fn(); held += 1; console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message.slice(0, 600)); }
};
let seed = 7;
const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const encode = (p, values) => { const { ok, error } = host.call({ op: 'encode', record: p, values }); assert.ok(ok, error && error.message); return ok.runs; };
const decode = (runs, hz) => host.call({ op: 'decode', records: protocols, burst: { runs, ...(hz ? { hz } : {}) } }).ok;
const examine = (runs, records = protocols) => host.call({ op: 'examine', records, burst: { runs } }).ok;
const head = (p) => (p.line.mark ? 1 : (p.frame.lead || [0, 0])[1]); // the symbols before the first bit
const wide = (p) => (p.line.complement ? 2 : 1); // the symbols of a bit
const row = (p) => 2 * (wide(p) * p.frame.bits + head(p)); // runs of one row: its mark or its preamble, and its bits
const agree = (p) => (p.checks.find((c) => c.kind === 'agree') || { times: 1 }).times;
const summed = (p) => p.checks.some((c) => ['crc', 'xor', 'lfsr'].includes(c.kind));
/** The bits of a record's example: its last digit has only those that are left. */
const bitsOf = ({ example, frame }) => [...example.raw].flatMap((d, i) => [...parseInt(d, 16).toString(2).padStart(Math.min(4, frame.bits - 4 * i), '0')].map(Number));
/** A row of a coding of cells as this file keys it: no code of the encoder's. */
const keyedByHand = ({ line, frame }, bits) => {
  const sync = [...frame.after[1].toString(2).padStart(frame.after[0], '0')].map(Number);
  const high = line.first === 'gap' ? 0 : 1;
  const cells = [...sync, ...bits].flatMap((b) => (line.code === 'nrz' ? [b] : b === high ? [1, 0] : [0, 1])).join('');
  return cells.replace(/^0+|0+$/g, '').match(/1+|0+/g).map((run) => run.length * line.cell);
};
/** The burst with one bit of every row turned over, as the record writes it. */
const turned = (p, runs, bit) => {
  if (p.line.code) {
    const bits = bitsOf(p);
    bits[bit] ^= 1;
    return keyedByHand(p, bits);
  }
  const out = [...runs];
  for (let r = 0; r < p.frame.repeats; r += 1) for (let half = 0; half < wide(p); half += 1) {
    const at = r * row(p) + 2 * (head(p) + wide(p) * bit + half);
    const is = (k) => p.line[k].every((us, i) => at + i >= runs.length || runs[at + i] === us);
    p.line[is('one') ? 'zero' : 'one'].forEach((us, i) => { if (at + i < runs.length) out[at + i] = us; });
  }
  return out;
};

check('server/protocols.json is what the scripts say, and every field kind has a meaning', () => {
  const r = spawnSync(process.execPath, [join(root, 'scripts/protocols.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(protocols.map((p) => `${p.id}.rhai`), readdirSync(join(root, 'protocols')).filter((f) => f.endsWith('.rhai')).sort());
  for (const [name, k] of Object.entries(kinds)) assert.ok(k.label && k.order && ['integer', 'number', 'boolean', 'string'].includes(k.type), name);
  assert.equal(kinds.id.personal, true, 'a device number is personal');
});
const bursts = protocols.filter((p) => p.radio.kind === 'ook');

// Frames other people printed of their own devices, as their bits stand on the air: bits nobody knows the
// meaning of are in them too, so no example can be one. Each is keyed by this file, not by the encoder.
const published = {
  'oregon-thgr810': [ // R. W. Lakes, ArduinoWeatherOS: MainWeather_09.ino and SampleDump.txt
    ['f14283d192400211a', { channel: 1, id: 188, battery_ok: true, temperature: 24.9, humidity: 40 }],
    ['f1428cb004808e3a2', { channel: 1, id: 211, battery_ok: true, temperature: 12, humidity: 71 }],
  ],
  'oregon-wgr800': [['89120170003e00200c2', { id: 232, battery_ok: true, wind_from: 0, gust: 2.52, wind: 1.44 }]],
  'ambient-f007th': [ // the posts of three people: two sensors, one read before the check was known
    ['45e814642289', { id: 232, battery_ok: true, channel: 2, temperature: 22.4, humidity: 34 }],
    ['454f044b0b52', { id: 79, battery_ok: true, channel: 1, temperature: 21.1, humidity: 11 }],
    ['454f044f0d0f', { id: 79, battery_ok: true, channel: 1, temperature: 21.3, humidity: 13 }],
  ],
};
for (const [id, frames] of Object.entries(published)) check(`${id}: the frames its sources print are read`, () => {
  const p = protocols.find((x) => x.id === id);
  for (const [raw, values] of frames) {
    const { reading, status } = examine(keyedByHand(p, bitsOf({ example: { raw }, frame: p.frame })));
    assert.equal(status, 'valid', raw);
    assert.deepEqual([reading.protocol, reading.values], [id, values], raw);
  }
});
for (const p of bursts) {
  const values = p.example.values;
  check(`${p.id}: every field is read back at both its ends`, () => {
    for (const f of p.fields.filter((x) => x.name)) {
      const ends = kinds[f.name].type === 'boolean' ? [false, true] : f.only ? f.only : (() => {
        const step = f.scale || 1;
        const [low, high] = span(f);
        const to = (raw) => {
          const v = (raw + (f.add || 0)) * step;
          return f.fahrenheit ? Math.round(((v - 32) / 1.8) * 10) / 10 : Math.round(v * 1e6) / 1e6;
        };
        const within = [];
        for (let raw = low; raw <= high; raw += Math.max(1, Math.floor((high - low) / 4096))) if (to(raw) >= (f.min ?? -Infinity) && to(raw) <= (f.max ?? Infinity)) within.push(to(raw));
        return [within[0], within.at(-1)];
      })();
      for (const end of ends) {
        const said = examine(encode(p, { ...values, [f.name]: end }));
        // a record and its rival may send one frame: then each reads it, and neither is believed
        const got = said.reading || said.candidates.find((c) => c.protocol === p.id && c.status === 'valid');
        assert.ok(got || p.rivals, `${f.name} at ${end}: ${said.status}`);
        assert.deepEqual([got.protocol, got.values], [p.id, { ...values, [f.name]: end }], `${f.name} at ${end}`);
        assert.equal(got.count, p.frame.repeats);
      }
      const past = 'max' in f && !f.fahrenheit && host.call({ op: 'encode', record: p, values: { ...values, [f.name]: f.max + (f.scale || 1) } });
      if (past && past.ok) assert.deepEqual(decode(past.ok.runs).filter((r) => r.protocol === p.id), [], `${f.name} above its range is no reading`);
    }
  });
  check(`${p.id}: a clock that is off and pulses that wander are still read`, () => {
    // a line of cells has the clock of a crystal: no pulse in it says how long the others are. Any other may be 15 % off,
    // or as much as a record leaves that holds its times to less
    const off = p.line.code ? 0.02 : Math.min(0.15, Math.round(100 * p.line.tolerance - 5) / 100);
    for (const drift of [1 - off, 1, 1 + off]) for (let i = 0; i < 20; i += 1) {
      const runs = encode(p, values).map((r) => r * drift * (0.96 + 0.08 * random()));
      const got = examine(runs).candidates.find((c) => c.protocol === p.id && c.status === 'valid');
      assert.ok(got && got.protocol === p.id && got.raw === p.example.raw, `at ${drift}`);
    }
  });
  if (summed(p)) check(`${p.id}: no single wrong bit gets past its check`, () => {
    const runs = encode(p, values);
    for (let bit = 0; bit < p.frame.bits; bit += 1) {
      const [mine] = examine(turned(p, runs, bit), [p]).candidates;
      assert.ok(!mine || (mine.status === 'partial' && mine.integrity === 'failed'), `bit ${bit}`);
    }
  });
  if (agree(p) >= 3 && p.frame.repeats >= 5) check(`${p.id}: what does not repeat is not shown`, () => {
    const runs = encode(p, values);
    const decode = (r) => host.call({ op: 'decode', records: [p], burst: { runs: r } }).ok;
    assert.deepEqual(decode(runs.slice(0, 2 * row(p) + 1)), [], 'two rows');
    assert.equal(decode(runs.slice(0, agree(p) * row(p) + 1))[0].count, agree(p), 'as many as are asked for');
    // another bit damaged in each row but two: nothing three rows agree on
    const hurt = [...runs];
    for (let r = 2; r < p.frame.repeats; r += 1) hurt[r * row(p) + 2 + 2 * r] *= 9;
    assert.deepEqual(decode(hurt), []);
    hurt.splice(2 * row(p), row(p), ...runs.slice(0, row(p)));
    assert.equal(decode(hurt)[0].count, 3, 'one of them whole again');
  });
  check(`${p.id}: only near its own frequency`, () => {
    const runs = encode(p, values);
    const at = (off) => decode(runs, (p.radio.mhz + off) * 1e6).filter((r) => r.protocol === p.id).length;
    assert.deepEqual([at(0), at(p.radio.within * 0.9), at(p.radio.within * 1.2)], [1, 1, 0]);
  });
}
check('a Nexus-TH and a Rubicson share a frame: the check decides, whatever the order, and what it cannot decide is said', () => {
  const [nexus, rubicson] = ['nexus-th', 'rubicson'].map((id) => protocols.find((p) => p.id === id));
  let shared = 0;
  let open = 0;
  for (let t = -500; t <= 700; t += 1) {
    const cold = { id: 90, battery_ok: true, channel: 2, temperature: t / 10 };
    const runs = encode(rubicson, cold);
    for (const records of [protocols, [...protocols].reverse()]) {
      const said = examine(runs, records);
      assert.deepEqual([said.status, said.reading.protocol, said.reading.integrity, said.reading.values], ['valid', 'rubicson', 'passed', cold]);
      if (said.candidates.length === 2) shared += 1;
    }
    // and a real Nexus: a humidity that happens to be the check is the one frame that cannot be told
    for (const humidity of [0, 37, 100]) {
      const said = examine(encode(nexus, { ...cold, humidity }));
      assert.equal(said.candidates.find((c) => c.protocol === 'nexus-th').values.humidity, humidity);
      if (said.reading.protocol !== 'nexus-th') { open += 1; assert.equal(said.candidates.length, 2, 'the rival is named'); }
    }
  }
  console.log(`     ${shared / 2} of 1201 Rubicson frames read as a Nexus too; ${open} of 3603 Nexus frames pass the check by chance`);
  assert.ok(shared > 0 && open / 3603 < 2 / 256);
});
check('noise is no device: ten thousand random bursts, no reading', () => {
  for (let i = 0; i < 10000; i += 1) {
    const runs = Array.from({ length: 40 + Math.floor(random() * 200) }, () => 100 + random() ** 3 * 8000);
    assert.deepEqual(decode(runs), []);
  }
});
check('noise made of the right pulses is a reading as seldom as the check allows', () => {
  // the worst case for a lone row: every pulse is one the record knows, only the bits are random
  for (const p of bursts.filter((x) => agree(x) === 1)) {
    const tries = 20000;
    let read = 0;
    for (let i = 0; i < tries; i += 1) {
      const bits = Array.from({ length: head(p) + p.frame.bits }, (_, k) => k < head(p) || random() < 0.5);
      // a row with a mark opens with it, and a pulse closes its last bit
      const runs = p.line.code ? keyedByHand(p, bits.map(Number)) : bits.flatMap((b, k) => (p.line.mark && !k ? p.line.mark : p.line[b ? 'one' : 'zero']));
      read += examine(p.line.code ? runs : p.line.mark ? [...runs, 400] : runs.slice(0, -1), [p]).status === 'valid';
    }
    console.log(`     ${p.id}: ${read} of ${tries} random frames`);
    assert.ok(read / tries < 1 / 256 / 8, `${read} of ${tries}`); // the eight bits of the sum, and the constant bits
  }
});
check('benchmark: one burst against every protocol costs no more than a measured share of plain work on the same machine', () => {
  // GitHub's machines differ by half: the same code took 2.5 to 5.0 ms there. So it is measured against work that does
  // not change, each try beside its own piece of it, and a machine's speed falls out.
  const sent = bursts.map((p) => encode(p, p.example.values));
  const plain = () => { let n = 0; for (let k = 0; k < 400; k += 1) n += Array.from({ length: 64 }, (_, i) => (i * 7919 + k) % 641).map((x) => Math.abs(x - 320)).filter((x) => x < 160).reduce((x, y) => x + y, 0); return n; };
  const time = (fn) => { const t = performance.now(); fn(); return performance.now() - t; };
  const half = (all) => all.sort((x, y) => x - y)[all.length >> 1];
  for (let i = 0; i < 50; i += 1) { decode(sent[i % sent.length]); plain(); } // compiled first
  const tries = Array.from({ length: 200 }, (_, i) => [time(() => decode(sent[i % sent.length])), time(plain)]);
  const [took, work] = [half(tries.map((x) => x[0])), half(tries.map((x) => x[1]))];
  const lasts = Math.min(...sent.map((runs) => runs.reduce((x, y) => x + Math.abs(y), 0))) / 1000;
  console.log(`     half of the tries within ${took.toFixed(2)} ms, ${(took / work).toFixed(2)} of the plain work; the shortest burst lasts ${lasts.toFixed(1)} ms`);
  assert.ok(took / work < 4, `${took} ms is ${took / work} of the plain work`);
  assert.ok(took < lasts, 'a burst is read before the next one can have come');
});
check('a record says in one sentence what is wrong with it', () => {
  const p = protocols.find((x) => x.id === 'nexus-th');
  const says = (change) => { const r = structuredClone(p); change(r); return wrong(r, kinds).join(' | '); };
  assert.equal(says(() => {}), '');
  assert.match(says((r) => { r.frame.bits = 37; }), /the fields hold 36 bits, the frame 37/);
  assert.match(says((r) => { r.line.one = [500, 1300]; }), /zero and one cannot be told apart/);
  assert.match(says((r) => { r.checks[0].times = 13; }), /13 equal rows are asked for, 12 are sent/);
  assert.match(says((r) => { r.fields[0].name = 'serial'; }), /named serial, which server\/kinds.json does not know/);
  assert.match(says((r) => { r.fields[0].name = 'humidity'; }), /names humidity again/);
  assert.match(says((r) => { r.fields[2].fixed = 2; }), /fields\[2\] is fixed/);
  assert.match(says((r) => { r.fields[0].name = 'battery_ok'; }), /battery_ok is a boolean, in 8 bits/);
  assert.match(says((r) => { r.fields[0].signed = true; r.fields[0].magnitude = true; }), /two ways to be negative/);
  assert.match(says((r) => { r.fields[0].absent = 256; }), /absent does not fit its 8 bits/);
  for (const min of [-1, 100]) assert.match(says((r) => { r.fields.find((f) => f.name === 'humidity').min = min; }), /its min is inside what humidity can be, from 0 to 100/);
  assert.match(says((r) => { r.frame.tail = 2; }), /only a sum in the frame makes that safe/);
  assert.match(says((r) => { r.frame.lead = [1, 2]; }), /frame\.lead is/);
  assert.match(says((r) => { r.checks.push({ kind: 'crc', width: 8, poly: 7, init: 0, over: [0, 28] }); }), /1 sums are stated and 0 stand in the frame/);
  assert.match(says((r) => { r.checks[0].poly = 7; }), /the check agree has no poly/);
  const lone = protocols.find((x) => x.id === 'wh2');
  const sums = (change) => { const r = structuredClone(lone); change(r); return wrong(r, kinds).join(' | '); };
  assert.equal(sums(() => {}), '');
  assert.match(sums((r) => { r.frame.repeats = 2; }), /without a mark a frame is one row/);
  assert.match(sums((r) => { r.line.zero = [500, 2000]; }), /a bit is told by its pulse/);
  assert.match(sums((r) => { r.fields.at(-1).name = 'id'; }), /is the check: it has bits and nothing else/);
  assert.match(sums((r) => { delete r.checks[0].init; }), /the check crc needs init/);
  assert.match(sums((r) => { r.checks[0].width = 9; }), /the sum has 9 bits, its place 8/);
  assert.match(sums((r) => { r.checks[0].poly = 256; }), /poly does not fit 8 bits/);
  assert.match(sums((r) => { r.checks[0].over = [0, 33]; }), /the sum covers itself/);
  assert.match(sums((r) => { r.checks[0].width = 4; r.fields.at(-1).bits = 4; r.frame.bits = 36; r.checks[0].poly = 3; }), /fewer than 8 bits proves no lone row/);
  const example = (change) => { const r = structuredClone(p); change(r); return proven(host, r).join(' | '); };
  assert.equal(example(() => {}), '');
  assert.match(example((r) => { r.example.values.channel = 9; }), /does not encode: channel does not fit/);
  assert.match(example((r) => { r.example.raw = '5a9ff4f3e'; }), /make 5a9ff4f3f, not 5a9ff4f3e/);
  assert.match(example((r) => { r.fields.at(-1).max = 50; }), /is not read back/);
  assert.match(example((r) => { r.example.values.extra = 1; }), /the example's extra is read as nothing, not 1/);
});
// two invented devices: no record of protocols/ uses these codings and checks yet
const INVENTED = {
  'cellar-meter': `compose([base("modulation/ook-433"), base("coding/manchester"), base("framing/checked"), #{
    label: "Cellar meter", category: "weather", about: "An invented thermometer in Manchester code, for the tests alone.",
    line: #{ cell: 500, gap: 4000 }, frame: #{ bits: 32, after: [12, 1] },
    fields: [field("id", 8), field("temperature", 16, #{ signed: true, scale: 0.1 }), check(8)], checks: [xor(8, #{ over: [0, 24] })],
    example: #{ raw: "5a00d78d", values: #{ id: 90, temperature: 21.5 } }, sources: ["https://example.org/invented"] }])`,
  'cellar-probe': `compose([base("modulation/ook-433"), base("coding/nrz"), base("framing/checked"), #{
    label: "Cellar probe", category: "weather", about: "An invented probe that keys its bits as they are, for the tests alone.",
    line: #{ cell: 100, gap: 3000 }, frame: #{ bits: 25, after: [16, 43565] },
    fields: [field("id", 8), field("humidity", 8), check(8), check(1)],
    checks: [lfsr(8, 152, 241, #{ over: [0, 16] }), parity(#{ over: [0, 24], odd: true })],
    example: #{ raw: "0729ff1", values: #{ id: 7, humidity: 41 } }, sources: ["https://example.org/invented"] }])`,
};
const invented = (() => {
  const dir = mkdtempSync(join(tmpdir(), 'invented-'));
  const build = () => spawnSync(process.execPath, [join(root, 'scripts/protocols.mjs'), '--root', dir], { encoding: 'utf8' });
  try {
    cpSync(join(root, 'protocols/base'), join(dir, 'protocols/base'), { recursive: true });
    mkdirSync(join(dir, 'server'));
    for (const [id, text] of Object.entries(INVENTED)) writeFileSync(join(dir, `protocols/${id}.rhai`), text);
    const r = build();
    return { said: r.stderr, protocols: r.status ? [] : JSON.parse(readFileSync(join(dir, 'server/protocols.json'), 'utf8')).protocols };
  } finally { rmSync(dir, { recursive: true }); }
})();
check('a line of cells is built from its script, and read as this file keys it by hand', () => {
  assert.deepEqual([invented.said, invented.protocols.map((p) => p.id)], ['', Object.keys(INVENTED)]);
  for (const p of invented.protocols) {
    assert.equal(wrong(p, kinds).join(), '');
    const sent = encode(p, p.example.values);
    const bits = bitsOf(p);
    assert.deepEqual(keyedByHand(p, bits), sent, p.id);
    for (const clock of [0.98, 1, 1.02]) assert.deepEqual(examine(sent.map((x) => x * clock), [p]).reading.values, p.example.values);
    for (let bit = 0; bit < p.frame.bits; bit += 1) assert.equal(examine(turned(p, sent, bit), [p]).reading, null, `${p.id}, bit ${bit}`);
  }
});
check('what is wrong with a line of cells and its checks is said', () => {
  const [meter, probe] = invented.protocols;
  const says = (p, change) => { const r = structuredClone(p); change(r); return wrong(r, kinds).join(' | '); };
  for (const [p, change, what] of [
    [meter, (r) => { delete r.line.cell; }, /manchester needs line\.cell/], [meter, (r) => { r.line.zero = [1, 2]; }, /manchester has no line\.zero/],
    [probe, (r) => { r.line.first = 'gap'; }, /nrz has no line\.first/], [meter, (r) => { delete r.frame.after; }, /needs frame\.after/],
    [meter, (r) => { r.frame.after = [3, 1]; }, /frame\.after is 12 to 32 bits/],
    ...[[12, 0xfff], [12, 0xaaa], [16, 0x5555], [12, 0x924], [16, 0xcccc]].map((after) => [probe, (r) => { r.frame.after = after; }, /only repeats itself/]),
    [meter, (r) => { r.frame.after = [12, 0xaaa]; }, /only repeats itself/], [meter, (r) => { r.frame.lead = [1, 2]; }, /has no frame\.lead/],
    [meter, (r) => { r.line.gap = 900; }, /line\.gap is 3 to 64 cells/], [probe, (r) => { r.line.gap = 2500; }, /line\.gap is 26 to 64 cells/],
    [probe, (r) => { r.fields.splice(1, 0, { bits: 60, name: 'other' }); }, /line\.gap is 64 to 64 cells/],
    [probe, (r) => { r.checks[0].gen = 127; }, /its keys run out/], [meter, (r) => { r.checks[0].over = [0, 0]; }, /covers no bit/],
    [meter, (r) => { r.checks[0].over = [0, 16]; }, /temperature stands under no check/],
    [probe, (r) => { r.checks.push(r.checks[1]); r.fields.push({ bits: 1, check: true }); r.frame.bits += 1; }, /is stated twice/], [meter, (r) => { r.checks = [{ kind: 'agree', times: 3 }]; }, /only a check in the frame proves one/],
    [probe, (r) => { r.checks[1].width = 2; }, /a parity is one bit/], [probe, (r) => { r.checks[0].width = 3; }, /has 4 bits at least/],
    [meter, (r) => { r.checks[0].over = [0, 20]; }, /takes 8 bits at a time/], [probe, (r) => { r.checks[0].key = 256; }, /key does not fit 8 bits/],
    [meter, (r) => { r.checks[0] = { kind: 'crc', width: 8, poly: 7, init: 0, reflect: true, over: [0, 20] }; }, /of whole bytes/],
    [meter, (r) => { r.checks[0].little = true; r.checks[0].lsb = true; }, /in one order/],
    [protocols.find((x) => x.id === 'nexus-th'), (r) => { r.frame.after = [8, 1]; }, /frame\.after is for a coding of cells/],
    [protocols.find((x) => x.id === 'nexus-th'), (r) => { delete r.line.zero; }, /a line of pairs needs line\.zero/],
  ]) assert.match(says(p, change), what);
});
check('what is wrong with a line of bits and complements is said, and a page says what it is', () => {
  const p = protocols.find((x) => x.line.complement);
  const says = (change) => { const r = structuredClone(p); change(r); return wrong(r, kinds).join(' | '); };
  assert.equal(says(() => {}), '');
  assert.match(says((r) => { delete r.line.mark; }), /a line of bits and complements has a mark/);
  assert.match(says((r) => { r.line.first = 'gap'; }), /and its pulses first/);
  assert.match(says((r) => { r.frame.lead = [1, 2]; }), /has no frame\.lead/);
  assert.match(says((r) => { r.frame.tail = 2; }), /has no frame\.tail/);
  assert.match(wrong({ ...invented.protocols[0], line: { ...invented.protocols[0].line, complement: true } }, kinds).join(), /manchester has no line\.complement/);
  assert.deepEqual(keyed(p).slice(0, 2).map((x) => x[1]), ['pulse 280 µs, gap 280 µs, then pulse 280 µs, gap 1400 µs', 'pulse 280 µs, gap 1400 µs, then pulse 280 µs, gap 280 µs']);
});
check('a page says in words how each coding stands on the air and what proves a frame', () => {
  const [meter, probe] = invented.protocols;
  assert.deepEqual(keyed(meter), [['A zero', 'carrier off, then carrier on'], ['A one', 'carrier on, then carrier off'], ['Half a bit', '500 µs'], ['Before the frame', '000000000001']]);
  assert.equal(keyed({ ...meter, line: { ...meter.line, first: 'gap' } })[1][1], 'carrier off, then carrier on');
  assert.deepEqual(keyed(probe).slice(0, 3), [['A zero', 'carrier off'], ['A one', 'carrier on'], ['A bit', '100 µs']]);
  assert.deepEqual(keyed({ line: { zero: [1, 2], one: [2, 1], mark: [36, 1], unit: [150, 600], first: 'gap' }, frame: {} }).map((x) => x[1]),
    ['gap 1 T, pulse 2 T', 'gap 2 T, pulse 1 T', 'gap 36 T, pulse 1 T', '150 to 600 µs, measured in each burst']);
  assert.deepEqual(keyed({ line: { zero: [500, 1000], one: [500, 2000] }, frame: { lead: [6, 9] } }).map((x) => x[1]), ['pulse 500 µs, gap 1000 µs', 'pulse 500 µs, gap 2000 µs', '6 to 9 ones']);
  assert.equal(proves([{ kind: 'agree', times: 3 }, ...['crc', 'sum', 'xor', 'lfsr', 'parity'].map((kind) => ({ kind, width: 8 }))]),
    '3 equal rows, a check of 8 bits in the frame, a sum of 8 bits in the frame, an exclusive or of 8 bits in the frame, a digest of 8 bits in the frame, a parity bit in the frame');
});
check('a record of Mode S is proven by its frames, and says no timing of its own', () => {
  const p = protocols.find((x) => x.radio.kind === 'mode-s');
  const change = (fn) => { const r = structuredClone(p); fn(r); return r; };
  const says = (fn) => wrong(change(fn), kinds).join(' | ');
  assert.equal(says(() => {}), '');
  assert.match(says((r) => { r.line = {}; }), /line is not for mode-s to say/);
  assert.match(says((r) => { delete r.example.frames; }), /example\.frames is missing/);
  assert.match(says((r) => { r.example.frames[0] = 'x'.repeat(28); }), /is no frame of 14 bytes/);
  assert.match(says((r) => { r.fields[1].bits = 8; }), /fields\[1\] has a width/);
  assert.match(says((r) => { r.fields[1].name = 'altitude'; }), /names altitude again/);
  assert.match(wrong({ ...protocols[0], fields: [{ name: 'id' }] }, kinds).join(), /fields\[0\]\.bits is missing/);
  assert.match(wrong(Object.fromEntries(Object.entries(protocols[0]).filter(([k]) => k !== 'line')), kinds).join(), /line is missing/);
  const heard = (fn) => proven(host, change(fn), dsp).join(' | ');
  assert.equal(heard(() => {}), '');
  assert.match(heard((r) => { r.example.values.altitude = 35000; }), /altitude is read as 36000, not 35000/);
  assert.match(heard((r) => { r.example.values.id = 1; }), /the example's id is 1, its first frame's 15728641/);
  assert.match(heard((r) => { r.example.frames[8] = r.example.frames[8].replace('4c93', '4c92'); r.example.frames.splice(9); r.example.frames[4] = r.example.frames[8]; }), /aircraft are heard|is read as/);
  const pulses = runs(host, p);
  assert.ok(pulses.length % 2 === 1 && pulses.every((x) => x >= 0.5) && Math.abs(pulses.reduce((a, b) => a + b) - (10000 * (p.example.frames.length - 1) + 120)) <= 0.5, 'a pulse first and last, one frame every 10 ms');
});
check('a record says for itself how far from its frequency its device is looked for', () => {
  const [nexus] = protocols.filter((p) => p.id === 'nexus-th');
  const wide = { ...nexus, radio: { ...nexus.radio, within: 0.3 } };
  const read = (record, off) => host.call({ op: 'examine', records: [record], burst: { hz: (433.92 + off) * 1e6, runs: nexus.example.runs } }).ok.status;
  assert.deepEqual([read(nexus, 0.25), read(wide, 0.25), read(wide, -0.25), read(wide, 0.35)], ['no_match', 'valid', 'valid', 'no_match']);
});
check('the example of protocols/README.md is a protocol the build takes', () => {
  const source = /```rhai\n([\s\S]*?)```/.exec(readFileSync(join(root, 'protocols/README.md'), 'utf8'))[1];
  const dir = mkdtempSync(join(tmpdir(), 'readme-'));
  try {
    cpSync(join(root, 'protocols/base'), join(dir, 'protocols/base'), { recursive: true });
    mkdirSync(join(dir, 'server'));
    writeFileSync(join(dir, 'protocols/garden-sensor.rhai'), source);
    const r = spawnSync(process.execPath, [join(root, 'scripts/protocols.mjs'), '--root', dir], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  } finally { rmSync(dir, { recursive: true }); }
});
check('the build refuses a stale file, a broken level, a level that oversteps, a misnamed file and a double', () => {
  const dir = mkdtempSync(join(tmpdir(), 'protocols-'));
  const run = (...args) => spawnSync(process.execPath, [join(root, 'scripts/protocols.mjs'), ...args, '--root', dir], { encoding: 'utf8' });
  const put = (name, text) => writeFileSync(join(dir, 'protocols', name), text);
  const nexus = readFileSync(join(root, 'protocols/nexus-th.rhai'), 'utf8');
  try {
    cpSync(join(root, 'protocols'), join(dir, 'protocols'), { recursive: true });
    mkdirSync(join(dir, 'server'));
    assert.equal(run().status, 0);
    assert.equal(readFileSync(join(dir, 'server/protocols.json'), 'utf8'), readFileSync(join(root, 'server/protocols.json'), 'utf8'));
    put('nexus-th.rhai', nexus.replace('63 } }', '64 } }').replace('5a9ff4f3f', '5a9ff4f40'));
    assert.equal(run('--check').status, 1, 'an example that changed and was not written');
    put('nexus-th.rhai', nexus);
    put('twin.rhai', nexus.replace('"Nexus-TH"', '"Twin"'));
    assert.match(run().stderr, /nexus-th\.rhai: its example is read by twin too/);
    put('twin.rhai', nexus);
    put('broken.rhai', '#{');
    put('short.rhai', '#{ label: "Short" }');
    put('false.rhai', nexus.replace('"Nexus-TH"', '"False"').replace('5a9ff4f3f', '5a9ff4f3e'));
    put('base/coding/greedy.rhai', '#{ line: #{}, checks: [] }');
    put('base/coding/bad.rhai', 'base("coding/none")');
    mkdirSync(join(dir, 'protocols/base/extra'));
    put('base/extra/x.rhai', '#{}');
    const r = run();
    assert.equal(r.status, 2);
    for (const says of [/twin\.rhai: the protocol "Nexus-TH" stands in nexus-th\.rhai/, /protocols\/broken\.rhai:\d+:\d+: /, /short\.rhai: about is missing/,
      /false\.rhai: the example's values make/, /greedy\.rhai: states checks, and may state only line/, /bad\.rhai:1:1: .*no base coding\/none/,
      /base\/extra\/x\.rhai: base\/ has the folders modulation, coding, framing/]) assert.match(r.stderr, says);
  } finally { rmSync(dir, { recursive: true }); }
});
check('HT12E reads a datasheet waveform written by hand, not by the encoder (gap-first)', () => {
  // Holtek 2^12-Series p.8 worked example a3e: A0..AD11 = 1 0 1 0 0 0 1 1 1 1 1 0, built straight
  // from Fig.4 (12-bit low pilot, sync pulse) and Fig.5 (a bit is the gap, then the pulse), so this
  // test shares no encoder with the decoder — it must fail on a pulse-first record.
  const ht = protocols.find((p) => p.id === 'ht12e');
  assert.ok(ht && ht.line.first === 'gap', 'ht12e is a gap-first record');
  const T = 300;
  const bits = [1, 0, 1, 0, 0, 0, 1, 1, 1, 1, 1, 0];
  const runs = [];
  for (let w = 0; w < 4; w += 1) {
    runs.push(T); // the sync pulse that opens a word
    for (const b of bits) runs.push(...(b ? [2 * T, T] : [T, 2 * T])); // each bit: gap, then pulse
    if (w < 3) runs.push(36 * T); // the 12-bit (36-element) pilot held low between words
  }
  const [got] = decode(runs, 433.92e6).filter((r) => r.protocol === 'ht12e');
  assert.equal(got && got.raw, 'a3e', 'the hand-built HT12E a3e burst reads a3e');
  assert.deepEqual(got.values, { id: 163, button: 14 }, 'and reads its fields');
});
/** What every record together reads of a burst: the readings, by protocol. */
const reads = (runs) => decode(runs, 433.92e6).map((r) => [r.protocol, r.raw, r.count, r.values]);
const binary = (hex, wide) => [...BigInt(`0x${hex}`).toString(2).padStart(wide, '0')].map(Number);
const times = (n, runs) => Array.from({ length: n }, () => runs).flat();
check('KlikAanKlikUit is read with the times rfcodes measured, and a dimmer is not', () => {
  // examples/testcodes/testcodes.ino of rfcodes, Copyright (c) Matthias Hertel, BSD 3-Clause (https://www.mathertel.de/License.aspx):
  // the microseconds of one row, sorted, so that they say how a real one strays and not whose it is. The number sent is invented.
  const pulses = [313, 314, 314, 315, 316, 316, 316, 317, 318, 318, 319, 319, 319, 319, 320, 320, 320, 320, 320, 321, 321, 322, 322, 322, 323, 323, 323, 323, 323, 323, 323, 324, 324, 324, 324, 324, 324, 324,
    325, 325, 325, 325, 325, 325, 325, 326, 326, 326, 326, 326, 327, 327, 327, 328, 328, 329, 329, 330, 330, 330, 332, 332, 336, 336];
  const short = [237, 239, 240, 242, 242, 243, 243, 244, 244, 245, 246, 246, 246, 246, 247, 247, 249, 249, 249, 249, 251, 252, 253, 254, 254, 254, 256, 257, 257, 258, 262, 265];
  const long = [1304, 1307, 1308, 1309, 1310, 1311, 1312, 1312, 1313, 1314, 1315, 1316, 1316, 1316, 1317, 1318, 1318, 1320, 1320, 1321, 1321, 1322, 1322, 1323, 1324, 1326, 1328, 1328, 1329, 1329, 1331, 1340];
  // a 0 is a short gap, then a long one, a 1 the other way round; 7 is prime to each list's length, so every time is used
  const sent = (raw) => { const n = [0, 0, 0]; const next = (list, k) => list[(7 * n[k]++) % list.length];
    return [327, 2760, ...binary(raw, 32).flatMap((b) => (b ? [long, short] : [short, long]).flatMap((g) => [next(pulses, 0), next(g, g === short ? 1 : 2)])), 321, 8387]; };
  const says = (channel) => ({ id: 12345678, group: false, on: false, channel });
  assert.deepEqual(reads([...times(4, sent('2f185380')), 321]), [['klikaanklikuit', '2f185380', 4, says(1)]]);
  assert.deepEqual(reads([...times(4, sent('2f185381')), 321]), [['klikaanklikuit', '2f185381', 4, says(2)]]);
  assert.deepEqual(reads([...times(2, sent('2f185380')), 321]), [], 'two rows');
  // on or off becomes two short gaps, and four bits of a level follow the channel
  const [on, off] = [[280, 1400, 280, 280], [280, 280, 280, 1400]];
  const dim = [280, 2800, ...binary('199', 27).flatMap((b) => (b ? on : off)), 280, 280, 280, 280, ...times(4, off), ...times(4, on), 280, 10640];
  assert.deepEqual(reads([...times(4, dim), 280]), []);
});
/** A row of X10: the long pulse, then a pulse a bit, 1.1 ms from the next for a zero and 2.2 for a one, and one that ends it. */
const x10 = (bits) => [8950, 4480, ...bits.flatMap((b) => [560, b ? 1640 : 540]), 560];
check('X10 is read from the streams printed in 1997, one row at a time, and from its maker\'s bytes', () => {
  // the samples of 1.1 ms as Cheung and Gumerman print them, without the first pulse: a pulse is a 1
  const printed = (text) => [8950, 4480, ...`1${text.replace(/ /g, '')}`.match(/10*/g).flatMap((s) => [560, s.length * 1100 - 560]).slice(0, -1)];
  const a1 = printed('10101111 11011101 01010101 11011111 10101101 01010101');
  assert.deepEqual(a1, x10(binary('609f20df', 32)), 'the bytes of WGL are the stream');
  assert.deepEqual(reads(a1), [['x10', '609f20df', 1, { id: 24, button: 4 }]], 'A1 off');
  assert.deepEqual(reads(printed('10101110 11101110 10110101 10101010 11110111 11010101')), [['x10', '649b7887', 1, { id: 25, button: 15 }]], 'A16 off');
  assert.deepEqual(reads(printed('10110111 01011011 01010111 11111010 11010101 01011101')), [['x10-security', '535c06f9', 1, { id: 83, message: 6 }]], 'the pendant');
  // a copy every 40 ms is as many bursts; in one burst they are counted
  assert.equal(reads([...a1, 40000, ...a1])[0][2], 2);
  // the closed contact of a DS10A, and nine bits more after it, whatever they are
  for (const more of [[], binary('005', 9), binary('140', 9)]) assert.deepEqual(reads(x10([...binary('5a55807f', 32), ...more])), [['x10-security', '5a55807f', 1, { id: 90, message: 128 }]]);
  assert.deepEqual(reads(x10([...binary('5a55807f', 32), ...binary('005', 10)])), [], 'ten bits more are another device');
});
check('X10: no frame is a remote\'s and a sensor\'s, and every byte that is not its complement is refused', () => {
  for (let b = 0; b < 256; b += 1) {
    const hex = (...bytes) => bytes.map((x) => x.toString(16).padStart(2, '0')).join('');
    const names = (...bytes) => reads(x10(binary(hex(...bytes), 32))).map((r) => r[0]);
    assert.deepEqual(names(b, b ^ 15, 6, 0xf9), ['x10-security'], `${b}`);
    assert.deepEqual(names(b, b ^ 255, 0x20, 0xdf), b & 3 ? [] : ['x10'], `${b}`);
    if (b !== 0xf9) assert.deepEqual(names(0x53, 0x5c, 6, b), []);
    if (b !== 0xdf) assert.deepEqual(names(0x60, 0x9f, 0x20, b), []);
  }
});
check('Visonic PowerCode is read from an open and a closed contact, at each clock its receiver takes', () => {
  // a long pulse a 1. The numbers are invented; the last four bits are the others together, worked out by hand
  for (const [text, raw, id, alarm] of [['111011011100101110101001 101100110000', '1234564cf', 0x123456, true], ['111011011100101110101001 111100110100', '1234560cb', 0x123456, false],
    ['010101000011001000010000 111100110010', 'abcdef0cd', 0xabcdef, false]]) for (const T of [330, 400, 500]) {
    const bits = [...text.replace(' ', '')];
    // a short pulse, then three units a bit, its gap first, as the recordings have it; ten units are between rows
    const packet = [T, ...bits.flatMap((b) => (b === '1' ? [T, 2 * T] : [2 * T, T]))];
    const burst = [...times(5, [...packet, 10 * T]), ...packet];
    assert.deepEqual(reads(burst), [['visonic-powercode', raw, 6, { id, tamper: false, alarm, battery_ok: true, restores: true, supervised: true }]], `${raw} at ${T}`);
    assert.deepEqual(reads([...packet, 10 * T, ...packet]), [], 'two rows');
  }
});
check('Dooya is read from the row its author walks through, and from the commands of the two others', () => {
  // [350, -700] is a 0, [700, -350] a 1; about 9.7 ms end a row
  const sky = (bits) => [4900, 1480, ...bits.flatMap((b) => (b ? [700, 350] : [350, 700])).slice(0, -1), 9700];
  const row = [...'0101010011101101001111001111101011101110'].map(Number);
  assert.deepEqual(reads(times(4, sky(row)).slice(0, -1)), [['dooya', '54ed3cfaee', 4, { id: 0x54ed3cfa, button: 0xee }]]);
  // Xmit_433.0: a zero is 720 on and 360 off, and closing is CC three times, then C3 five times: the row sent more often is read
  const close = (command) => [4740, 1480, ...binary(`a1b2c3dc${command}`, 40).flatMap((b) => (b ? [360, 720] : [720, 360])).slice(0, -1), 9000];
  assert.deepEqual(reads([...times(3, close('cc')), ...times(5, close('c3'))].slice(0, -1)), [['dooya', '5e4d3c233c', 5, { id: 0x5e4d3c23, button: 0x3c }]]);
  // the other controller's own times of a pulse and a gap
  const up = [4910, 1636, ...binary('123456761e', 40).flatMap((b) => (b ? [545, 454] : [272, 864])).slice(0, -1), 8000];
  assert.deepEqual(reads(times(3, up).slice(0, -1)), [['dooya', '123456761e', 3, { id: 0x12345676, button: 0x1e }]]);
});
check('an UM3750 is an HT12E on the air: it has no record of its own', () => {
  // its data sheet, page 2-6, at 100 kHz: 35 units low, a pulse of one, then a bit each 0.96 ms, low first
  const T = 320;
  const word = [T, ...binary('a3e', 12).flatMap((b) => (b ? [2 * T, T] : [T, 2 * T]))];
  assert.deepEqual(reads([...times(3, [...word, 35 * T]), ...word]), [['ht12e', 'a3e', 4, { id: 163, button: 14 }]]);
});
check('a named field that is one of a few numbers says no more than its bits and numbers that fit', () => {
  const p = protocols.find((x) => x.id === 'dooya');
  const says = (change) => { const r = structuredClone(p); change(r.fields.find((x) => x.only)); return wrong(r, kinds).join(' | '); };
  assert.equal(says(() => {}), '');
  assert.match(says((x) => { x.only = [17, 300]; }), /is only one of its numbers/);
  assert.match(says((x) => { x.scale = 2; }), /is only one of its numbers/);
});
check('equal rows of random bits: a frame without a check is as good as its constants, and is asked for three times', () => {
  // the worst case for these: every pulse is right and the row comes four times over, only the bits are random
  const rates = Object.fromEntries(['klikaanklikuit', 'dooya', 'visonic-powercode'].map((id) => {
    const p = protocols.find((x) => x.id === id);
    let got = 0;
    for (let i = 0; i < 20000; i += 1) {
      const symbols = Array.from({ length: wide(p) * p.frame.bits }, () => random() < 0.5);
      const unit = p.line.unit ? 400 : 1;
      const line = [...p.line.mark, ...symbols.flatMap((b) => p.line[b ? 'one' : 'zero'])].map((x) => x * unit);
      // a burst begins and ends with a pulse: of a line whose gap comes first the first gap is none
      got += examine(p.line.first ? times(4, line).slice(1) : [...times(4, line), p.line.mark[0] * unit], [p]).status === 'valid';
    }
    console.log(`     ${id}: ${got} of 20000 random rows, each four times`);
    return [id, got / 20000];
  }));
  assert.equal(rates.klikaanklikuit, 0, 'a random row is no pairs of complements');
  assert.ok(rates.dooya > 0.03 && rates.dooya < 0.05, 'ten numbers of 256');
  assert.ok(rates['visonic-powercode'] > 0.05 && rates['visonic-powercode'] < 0.075, 'four bits of check');
});
/* symbols of three states: the waveforms below are written from the sources, by no code of the encoder's */
const PINS = {
  // a pin as the data sheets draw it, in units: PT2262 p. 4, pulse then gap; Holtek 3^18 p. 5, gap then pulse
  pt2262: { 0: [1, 3, 1, 3], 1: [3, 1, 3, 1], F: [1, 3, 3, 1] },
  ht600: { 0: [1, 2, 1, 2], 1: [2, 1, 2, 1], F: [2, 1, 1, 2] },
};
const pins = (chip, word) => [...word.replace(/ /g, '')].flatMap((x) => PINS[chip][x]);
/** Four words of a PT2262, each with its sync behind it, as the chip sends them. */
const princeton = (word, us = 350) => Array.from({ length: 4 }, () => [...pins('pt2262', word), 1, 124 / 4]).flat().slice(0, -1).map((x) => x * us);
const read = (runs, id) => examine(runs).candidates.find((c) => c.protocol === id && c.status === 'valid');
const readers = (runs, records = protocols) => examine(runs, records).candidates.filter((c) => c.status === 'valid').map((c) => c.protocol).sort();
const SOCKETS = ['brennenstuhl-rcs-1000', 'conrad-rsl366'];

check('a measured burst of a socket remote is read as its author read it, and no brand is claimed', () => {
  // M. Hertel's capture, "unit 3, key 1 off", in microseconds; the sync pulse and its silence come first there
  const word = [446, 1267, 1304, 419, 439, 1276, 1299, 422, 434, 1280, 437, 1281, 436, 1281, 1293, 426, 430, 1289, 427, 1287, 429, 1291, 1283, 432,
    426, 1291, 1283, 441, 416, 1298, 1277, 442, 417, 1301, 1273, 447, 413, 1301, 1271, 449, 410, 1308, 1266, 459, 399, 1316, 399, 1316];
  const runs = [...[1, 2, 3].flatMap(() => [433, 13291, ...word]), 433];
  assert.deepEqual(read(runs, 'conrad-rsl366').values, { id: 3, channel: 1, on: false });
  assert.deepEqual([read(runs, 'pt2262').raw, read(runs, 'pt2262').count], ['511554', 3]);
  const said = examine(runs);
  assert.deepEqual([said.status, said.reading, readers(runs)], ['ambiguous', null, ['conrad-rsl366', 'ev1527', 'pt2262']]);
});
check('the words of the sources are read from pulses written by hand', () => {
  const of = (id, word) => read(princeton(word), id)?.values;
  // the captures of an AB440 whose switches stand on, off, on, on, on
  for (const [bits, channel, on] of [['000100000000010101010001', 1, true], ['000100000000010101010100', 1, false], ['000100000001000101010001', 2, true], ['000100000001010001010001', 3, true]]) {
    const word = bits.match(/../g).map((b) => ({ '00': '0', 11: '1', '01': 'F' })[b]).join('');
    assert.deepEqual(of('brennenstuhl-rcs-1000', word), { id: 23, channel, on }, bits);
  }
  assert.deepEqual(of('conrad-rsl366', 'FFF0 0FFF FFF F'), { id: 4, channel: 1, on: true });
  assert.equal(of('conrad-rsl366', '00FF 0FFF FFF F'), undefined, 'two houses at once');
  assert.deepEqual(of('pt2262', '1F0F1010 0001'), { id: [1, 2, 0, 2, 1, 0, 1, 0].reduce((n, d) => n * 3 + d, 0), button: 1 });
});
check('Holtek\'s HT680 example is read from the drawings of its data sheet (gap-first, its sync no pin)', () => {
  // p. 4: 36 units low, then the sync 1 1 2 2 1 1 2 2 1, high first; p. 5 the pins; p. 6 the word
  const word = [1, 1, 2, 2, 1, 1, 2, 2, 1, ...pins('ht600', '0F01FF1F00FF FFF1FF')];
  for (const T of [160, 330, 640]) {
    const runs = [...word, 36, ...word, 36, ...word].map((x) => x * T);
    const said = examine(runs);
    assert.deepEqual([said.status, said.reading?.protocol, said.reading?.raw, said.reading?.count], ['valid', 'ht600', '523ae0aaba', 3], `at ${T} us`);
  }
  const other = [1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 2, 2, 1, ...pins('ht600', 'F01FF1F00FF FFF1FF')]; // the first pin is the pair that is none
  assert.equal(examine([...other, 36, ...other, 36, ...other].map((x) => x * 330)).status, 'no_match');
});
check('sockets, chip and EV1527 share words: each names every rival it has, and no frame of theirs has one name', () => {
  const words = {
    'brennenstuhl-rcs-1000': () => Array.from({ length: 256 }, (_, i) => ({ id: i & 31, channel: ((i >> 5) & 3) + 1, on: i > 127 })),
    'conrad-rsl366': () => Array.from({ length: 32 }, (_, i) => ({ id: (i & 3) + 1, channel: ((i >> 2) & 3) + 1, on: i > 15 })),
  };
  const near = protocols.filter((p) => ['ev1527', 'pt2262', ...SOCKETS].includes(p.id));
  for (const id of SOCKETS) {
    const p = protocols.find((x) => x.id === id);
    const met = {};
    for (const v of words[id]()) {
      const runs = encode(p, v);
      const said = readers(runs, near);
      assert.ok(said.includes(id) && said.includes('pt2262') && said.includes('ev1527'), `${id} ${JSON.stringify(v)}`);
      assert.deepEqual([examine(runs, near).status, examine(runs, near).reading], ['ambiguous', null]);
      for (const other of said) if (other !== id) met[other] = (met[other] || 0) + 1;
    }
    console.log(`     ${id}: ${words[id]().length} words, of them read by ${Object.entries(met).map(([k, n]) => `${k} ${n}`).join(', ')}`);
    assert.deepEqual(Object.keys(met).sort(), [...p.rivals].sort(), id);
    for (const other of p.rivals) assert.ok(protocols.find((x) => x.id === other).rivals.includes(id), `${other} names ${id}`);
  }
});
check('the 37 bits of a ThermoPro TX-2 name it, and with a humidity of 0 they name nobody', () => {
  const tx2 = protocols.find((p) => p.id === 'thermopro-tx-2');
  const row = (humidity) => {
    const bits = [...binary('9', 4), ...binary('5a', 8), 1, 0, 0, 1, ...binary('107', 12), ...binary(humidity.toString(16).padStart(2, '0'), 8), 1];
    return [...times(6, [500, 8700, ...bits.flatMap((b) => [500, b ? 3836 : 1912])]), 500];
  };
  // its battery is low where a Prologue's bit of the same place says it is full
  assert.deepEqual([examine(row(51)).reading.protocol, examine(row(51)).reading.values.battery_ok], ['thermopro-tx-2', false]);
  assert.deepEqual(examine(row(1)).reading.values.humidity, 1);
  assert.equal(examine(row(0)).reading, null);
});
check('a sum of four bits does not make an Alecto V1 of a Prologue', () => {
  const by = (id) => protocols.find((p) => p.id === id);
  // every number a Prologue can have, at 7.6 °C and 45 %: the last four bits are for some the sum an Alecto V1 sends
  let both = 0;
  for (let id = 0; id < 256; id += 1) {
    const said = examine(encode(by('prologue'), { id, battery_ok: true, pressed: false, channel: 3, temperature: 7.6, humidity: 45 }));
    const by4 = said.candidates.filter((c) => c.status === 'valid' && c.protocol !== 'prologue').map((c) => c.protocol);
    if (by4.length) { both += 1; assert.deepEqual([by4, said.status, said.reading], [['alecto-v1'], 'ambiguous', null], `number ${id}`); } else assert.equal(said.reading.protocol, 'prologue', `number ${id}`);
  }
  assert.ok(both > 0 && both < 64, `${both} of 256 are open`);
  assert.ok(by('prologue').rivals.includes('alecto-v1') && by('alecto-v1').rivals.includes('prologue'));
  // a frame of an Alecto V1 that no Prologue sends is still one
  assert.equal(examine(encode(by('alecto-v1'), by('alecto-v1').example.values)).reading.protocol, 'alecto-v1');
});
check('a pair no pin makes is an EV1527 for certain, and a code without one is open', () => {
  const ev = protocols.find((p) => p.id === 'ev1527');
  let open = 0;
  const tries = 5000;
  for (let i = 0; i < tries; i += 1) {
    const id = Math.floor(random() * 2 ** 20);
    const button = Math.floor(random() * 16);
    const bits = (id * 16 + button).toString(2).padStart(24, '0');
    const said = examine(encode(ev, { id, button }));
    const pinned = bits.match(/../g).every((b) => b !== '10');
    assert.deepEqual([said.status, said.reading?.protocol], pinned ? ['ambiguous', undefined] : ['valid', 'ev1527'], bits);
    open += pinned;
  }
  console.log(`     ${open} of ${tries} random EV1527 codes fit a PT2262 too, by count (3/4)^12 = ${((0.75 ** 12) * 100).toFixed(2)} %`);
  assert.ok(Math.abs(open / tries - 0.75 ** 12) < 0.0125);
});
check('random rows of the right pulses, sent often enough: how seldom each record reads one', () => {
  // equal rows prove a frame was sent, not by whom: this is what the pins and the constants alone keep out
  const share = { pt2262: 0.75 ** 12, 'brennenstuhl-rcs-1000': 256 / 2 ** 24, 'conrad-rsl366': 32 / 2 ** 24, ht600: 0.75 ** 18 / 16 };
  for (const [id, most] of Object.entries(share)) {
    const p = protocols.find((x) => x.id === id);
    const plain = { ...p, fields: [{ name: 'id', bits: 16 }, { name: 'button', bits: p.frame.bits - 16 }] };
    const tries = 5000;
    let read = 0;
    for (let i = 0; i < tries; i += 1) {
      const runs = encode(plain, { id: Math.floor(random() * 2 ** 16), button: Math.floor(random() * 2 ** (p.frame.bits - 16)) });
      read += readers(runs, [p]).length;
    }
    console.log(`     ${id}: ${read} of ${tries} random rows, by count ${(most * 100).toPrecision(2)} %`);
    assert.ok(Math.abs(read / tries - most) < 0.02, `${id}: ${read} of ${tries}`);
  }
});
check('what is wrong with a field of symbols, or a list, is said', () => {
  const by = (id) => protocols.find((x) => x.id === id);
  const says = (id, change) => { const r = structuredClone(by(id)); change(r); return wrong(r, kinds).join(' | '); };
  for (const id of ['pt2262', 'ht600', ...SOCKETS]) assert.equal(says(id, () => {}), '', id);
  for (const [id, change, what] of [
    ['pt2262', (r) => { delete r.line.open; }, /fields\[0\] is of symbols: the line says in open/],
    ['pt2262', (r) => { r.fields[0].bits = 15; r.fields[1].bits = 9; }, /a symbol is two bits, and begins at an even one/],
    ['pt2262', (r) => { r.fields[0].signed = true; r.fields[0].bcd = true; }, /is of symbols, so it has no signed, no bcd/],
    ['pt2262', (r) => { r.fields[0].digits = [0, -1, 2]; }, /its digits are 0 and 1, or 0, 1 and 2/],
    ['pt2262', (r) => { r.fields[0].digits = [0, 1, 1]; }, /each for one state/],
    ['pt2262', (r) => { r.fields[0] = { name: 'id', bits: 16, tristate: true }; delete r.line.open; }, /fields\[0\] is of symbols/],
    ['conrad-rsl366', (r) => { r.fields[0].of[0] = 256; }, /not every number of it fits its 8 bits/],
    ['conrad-rsl366', (r) => { r.fields[0].lsb = true; }, /its bits are compared as they stand/],
    ['conrad-rsl366', (r) => { r.fields[3].of = [0, 1, 2]; }, /on is a boolean, in 2 bits/],
    ['conrad-rsl366', (r) => { r.fields[1].flip = true; }, /only a single bit is turned over/],
  ]) assert.match(says(id, change), what);
  const turned = structuredClone(by('conrad-rsl366'));
  turned.fields[3].flip = true;
  assert.equal(wrong(turned, kinds).join(), '', 'a list of two may be turned over, as a bit may');
});
check('a page says what a pin left open is on the air', () => {
  assert.equal(keyed(protocols.find((x) => x.id === 'pt2262')).find(([k]) => k === 'A pin left open')[1], 'a zero, then a one');
  assert.equal(keyed(protocols.find((x) => x.id === 'ht600')).find(([k]) => k === 'A pin left open')[1], 'a one, then a zero');
});
console.log(failed ? `protocols: ${failed} failed` : `protocols: ${held} cases held`);
process.exitCode = failed ? 1 : 0;
