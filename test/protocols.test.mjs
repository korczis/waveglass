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
import { proven, runs, wrong } from '../scripts/protocol-contract.mjs';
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
const row = (p) => 2 * (p.frame.bits + head(p)); // runs of one row: its mark or its preamble, and its bits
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
  for (let r = 0; r < p.frame.repeats; r += 1) {
    const at = r * row(p) + 2 * (head(p) + bit);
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
    ['45e814642289', { id: 232, channel: 2, temperature: 22.4, humidity: 34 }],
    ['454f044b0b52', { id: 79, channel: 1, temperature: 21.1, humidity: 11 }],
    ['454f044f0d0f', { id: 79, channel: 1, temperature: 21.3, humidity: 13 }],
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
      const ends = f.bits === 1 ? [false, true] : (() => {
        const step = f.scale || 1;
        const low = f.signed ? -(2 ** (f.bits - 1)) : f.magnitude ? 1 - 2 ** (f.bits - 1) : 0;
        const high = f.magnitude ? 2 ** (f.bits - 1) - 1 : f.bcd ? 10 ** (f.bits / 4) - 1 : low + 2 ** f.bits - 1;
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
  check(`${p.id}: a clock 15 % off and pulses that wander are still read`, () => {
    // a line of cells has the clock of a crystal: no pulse in it says how long the others are
    for (const drift of p.line.code ? [0.98, 1, 1.02] : [0.85, 1, 1.15]) for (let i = 0; i < 20; i += 1) {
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
      const runs = p.line.code ? keyedByHand(p, bits.map(Number)) : bits.flatMap((b) => p.line[b ? 'one' : 'zero']).slice(0, -1);
      read += examine(runs, [p]).status === 'valid';
    }
    console.log(`     ${p.id}: ${read} of ${tries} random frames`);
    assert.ok(read / tries < 1 / 256 / 8, `${read} of ${tries}`); // the eight bits of the sum, and the constant bits
  }
});
check('benchmark: one burst against every protocol in under 5 ms, half of 200 tries', () => {
  const sent = bursts.map((p) => encode(p, p.example.values));
  const took = Array.from({ length: 200 }, (_, i) => { const t = performance.now(); decode(sent[i % sent.length]); return performance.now() - t; }).sort((a, b) => a - b);
  console.log(`     median ${took[100].toFixed(2)} ms, 95th percentile ${took[190].toFixed(2)} ms`);
  assert.ok(took[100] < 5, `${took[100]} ms`);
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
  assert.match(example((r) => { r.example.values.extra = 1; }), /the example's extra is read as undefined, not 1/);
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
  assert.match(wrong({ ...protocols[0], frame: undefined, fields: [{ name: 'id' }] }, kinds).join(), /fields\[0\]\.bits is missing/);
  assert.match(wrong(Object.fromEntries(Object.entries(protocols[0]).filter(([k]) => k !== 'line')), kinds).join(), /line is missing/);
  const heard = (fn) => proven(host, change(fn), dsp).join(' | ');
  assert.equal(heard(() => {}), '');
  assert.match(heard((r) => { r.example.values.altitude = 35000; }), /altitude is read as 36000, not 35000/);
  assert.match(heard((r) => { r.example.values.id = 1; }), /the example's id is 1, its first frame's 15728641/);
  assert.match(heard((r) => { r.example.frames[8] = r.example.frames[8].replace('4c93', '4c92'); r.example.frames.splice(9); r.example.frames[4] = r.example.frames[8]; }), /aircraft are heard|is read as/);
  const pulses = runs(host, p);
  assert.ok(pulses.length % 2 === 1 && pulses.every((x) => x >= 0.5) && Math.abs(pulses.reduce((a, b) => a + b) - (10000 * (p.example.frames.length - 1) + 120)) <= 0.5, 'a pulse first and last, one frame every 10 ms');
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
console.log(failed ? `protocols: ${failed} failed` : `protocols: ${held} cases held`);
process.exitCode = failed ? 1 : 0;
