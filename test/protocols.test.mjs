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
import '../src/protocols.js';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const json = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const host = await globalThis.WaveglassBands.interpreter(readFileSync(join(root, 'src/wasm/rhai.wasm')));
const { wrong, proven } = globalThis.WaveglassProtocols;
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
const row = (p) => 2 * (p.frame.bits + 1); // runs of one row: its mark and its bits

check('server/protocols.json is what the scripts say, and every field kind has a meaning', () => {
  const r = spawnSync(process.execPath, [join(root, 'scripts/protocols.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(protocols.map((p) => `${p.id}.rhai`), readdirSync(join(root, 'protocols')).filter((f) => f.endsWith('.rhai')).sort());
  for (const [name, k] of Object.entries(kinds)) assert.ok(k.label && k.order && ['integer', 'number', 'boolean'].includes(k.type), name);
  assert.equal(kinds.id.personal, true, 'a device number is personal');
});
for (const p of protocols) {
  const values = p.example.values;
  check(`${p.id}: every field is read back at both its ends`, () => {
    for (const f of p.fields.filter((x) => x.name)) {
      const ends = f.bits === 1 ? [false, true] : (() => {
        const low = f.signed ? -(2 ** (f.bits - 1)) : 0;
        const to = (raw) => Math.round((raw + (f.add || 0)) * (f.scale || 1) * 1e6) / 1e6;
        return [Math.max(to(low), f.min ?? -Infinity), Math.min(to(low + 2 ** f.bits - 1), f.max ?? Infinity)];
      })();
      for (const end of ends) {
        const [got] = decode(encode(p, { ...values, [f.name]: end }));
        assert.deepEqual([got.protocol, got.values], [p.id, { ...values, [f.name]: end }], `${f.name} at ${end}`);
        assert.equal(got.count, p.frame.repeats);
      }
      if ('max' in f) assert.deepEqual(decode(encode(p, { ...values, [f.name]: f.max + (f.scale || 1) })), [], `${f.name} above its range is no reading`);
    }
  });
  check(`${p.id}: a clock 15 % off and pulses that wander are still read`, () => {
    for (const drift of [0.85, 1, 1.15]) for (let i = 0; i < 20; i += 1) {
      const runs = encode(p, values).map((r) => r * drift * (0.96 + 0.08 * random()));
      const [got] = decode(runs);
      assert.ok(got && got.raw === p.example.raw, `at ${drift}`);
    }
  });
  check(`${p.id}: what does not repeat is not shown`, () => {
    const runs = encode(p, values);
    assert.deepEqual(decode(runs.slice(0, 2 * row(p) + 1)), [], 'two rows');
    assert.equal(decode(runs.slice(0, 3 * row(p) + 1))[0].count, 3, 'three rows');
    // another bit damaged in each row but two: nothing three rows agree on
    const hurt = [...runs];
    for (let r = 2; r < p.frame.repeats; r += 1) hurt[r * row(p) + 2 + 2 * r] *= 9;
    assert.deepEqual(decode(hurt), []);
    hurt.splice(2 * row(p), row(p), ...runs.slice(0, row(p)));
    assert.equal(decode(hurt)[0].count, 3, 'one of them whole again');
  });
  check(`${p.id}: only near its own frequency`, () => {
    const runs = encode(p, values);
    const at = (off) => decode(runs, (p.radio.mhz + off) * 1e6).length;
    assert.deepEqual([at(0), at(p.radio.within * 0.9), at(p.radio.within * 1.2)], [1, 1, 0]);
  });
}
check('noise is no device: ten thousand random bursts, no reading', () => {
  for (let i = 0; i < 10000; i += 1) {
    const runs = Array.from({ length: 40 + Math.floor(random() * 200) }, () => 100 + random() ** 3 * 8000);
    assert.deepEqual(decode(runs), []);
  }
});
check('benchmark: one burst against every protocol in under 5 ms, half of 200 tries', () => {
  const bursts = protocols.map((p) => encode(p, p.example.values));
  const took = Array.from({ length: 200 }, (_, i) => { const t = performance.now(); decode(bursts[i % bursts.length]); return performance.now() - t; }).sort((a, b) => a - b);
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
  const example = (change) => { const r = structuredClone(p); change(r); return proven(host, r).join(' | '); };
  assert.equal(example(() => {}), '');
  assert.match(example((r) => { r.example.values.channel = 9; }), /does not encode: channel does not fit/);
  assert.match(example((r) => { r.example.raw = '5a9ff4f3e'; }), /make 5a9ff4f3f, not 5a9ff4f3e/);
  assert.match(example((r) => { r.fields.at(-1).max = 50; }), /is not read back/);
  assert.match(example((r) => { r.example.values.extra = 1; }), /the example's extra is read as undefined, not 1/);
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
console.log(failed ? `protocols: ${failed} failed` : `protocols: ${held} cases held`);
process.exitCode = failed ? 1 : 0;
