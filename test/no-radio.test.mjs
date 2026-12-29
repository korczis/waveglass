// No test opens a radio (test/no-radio.cjs, native/radio/tests/no_radio/mod.rs): the lock holds what it says, and every
// file of the tests that can start the server's program, a worker or a driver goes through it. One that does not is
// refused here by its file and line.
// Run: node --test test/no-radio.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { alone, meant, simulated } = createRequire(import.meta.url)('./no-radio.cjs');
const NONE = JSON.parse(readFileSync(join(ROOT, 'test/no-radio/env.json'), 'utf8'));
const read = (f) => readFileSync(join(ROOT, f), 'utf8');

// what opens a radio, or starts a program that can
const RUST = /CARGO_BIN_EXE_waveglass|\bSoapy::load\(|\bsoapy::|\bOwn::open\(|\bsupervised\(|\bworker::\{?\w/;
// the crates that hold the drivers, by what each is made of: whatever a test of theirs starts, itself too, goes through the lock
const CRATES = ['radio', 'server'];
const PROGRAM = /native\/waveglass|WAVEGLASS_PROGRAM/;
const STARTS = /(?<![.\w])(?:spawn|spawnSync|execFile|execFileSync|exec|execSync|fork)\(/;
const OTHERS = /\((?:process\.execPath|'(?:cc|git|node|jq|sh|bash|ffmpeg)')/;

/** The starts of `text` that do not go through the lock, as `line: why`. */
function loose(file, text) {
  const lines = text.split('\n');
  const said = [];
  const at = (i, why) => said.push(`${file}:${i + 1}: ${why}`);
  if (file.endsWith('.rs')) {
    const first = lines.findIndex((l) => RUST.test(l) && !/^\s*\/\//.test(l));
    const crate = CRATES.some((c) => file.startsWith(`native/${c}/`));
    if ((first >= 0 || crate) && !lines.includes('mod no_radio;')) at(Math.max(0, first), first < 0 ? 'a test of a crate that opens radios has no `mod no_radio;`' : 'it can start a radio and has no `mod no_radio;`');
    lines.forEach((l, i) => { if (/env_clear\(\)|env_remove\("(?:WAVEGLASS_SOAPYSDR|SOAPY_SDR_\w+)"\)/.test(l)) at(i, 'it takes the lock away from what it starts'); });
    return said;
  }
  if (!PROGRAM.test(text)) return said;
  lines.forEach((l, i) => {
    if (/^\s*\/\//.test(l)) return;
    const begun = lines.slice(Math.max(0, i - 3), i + 1).findLast((x) => STARTS.test(x)); // git and the like may have the shell's
    if (/\.\.\.process\.env/.test(l) && !(begun && OTHERS.test(begun))) at(i, 'it hands on the shell\'s own environment: alone({ … })');
    if (!STARTS.test(l) || OTHERS.test(l)) return;
    // the call and the lines it goes on over
    const call = lines.slice(i, i + 4).join('\n');
    if (!/\benv: (?:alone\(|\{ \.\.\.env\b)|\{ env\b/.test(call)) at(i, 'it starts the program without alone({ … })');
    else if (/\{ env\b(?!:)|\{ \.\.\.env\b/.test(call) && !/\benv = alone\(/.test(text)) at(i, 'its `env` is not made by alone({ … })');
  });
  return said;
}

/** The tests and benchmarks of a tree. */
const files = () => execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n')
  .filter((f) => /^native\/(?:.+\/)?(?:tests\/[^/]+|bench\w*)\.rs$|^test\/[^/]+\.(?:cjs|mjs)$/.test(f) && f !== 'test/no-radio.test.mjs' && statSync(join(ROOT, f), { throwIfNoEntry: false }));

test('every test that can start a radio goes through the lock', () => {
  const all = files();
  assert.ok(all.length > 100 && all.includes('native/server/tests/front.rs') && all.includes('native/radio/bench.rs') && all.includes('test/many.cjs'), `${all.length} files`);
  assert.deepEqual(all.flatMap((f) => loose(f, read(f))), []);
  assert.ok(all.filter((f) => f.endsWith('.cjs') && /\balone\(/.test(read(f))).length >= 7, 'the suites that start the program are seen');
});

test('the crates that hold the drivers are the ones named here', () => {
  const made = Object.fromEntries(execFileSync('git', ['ls-files', 'native/*/Cargo.toml', 'native/Cargo.toml'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n')
    .map((f) => [dirname(f), [...read(f).matchAll(/^\S+ = \{ path = "([^"]+)"/gm)].map(([, p]) => join(dirname(f), p))]));
  const holds = (c) => c === 'native/radio' || made[c].some(holds);
  assert.deepEqual(Object.keys(made).filter(holds), CRATES.map((c) => `native/${c}`));
});

test('a start beside the lock is refused, by its line', () => {
  const rs = (body) => loose('native/server/tests/x.rs', body);
  assert.deepEqual(rs('//! x\nuse a;\nlet c = Command::new(env!("CARGO_BIN_EXE_waveglass"));'), ['native/server/tests/x.rs:3: it can start a radio and has no `mod no_radio;`']);
  assert.deepEqual(rs('mod no_radio;\nlet c = Command::new(env!("CARGO_BIN_EXE_waveglass"));'), []);
  assert.deepEqual(rs('mod no_radio;\nc.env_clear();\nc.env_remove("WAVEGLASS_SOAPYSDR");').map((l) => l.split(': ')[0]), ['native/server/tests/x.rs:2', 'native/server/tests/x.rs:3']);
  assert.equal(loose('native/radio/tests/x.rs', '//! nothing yet').length, 1, 'a new file of the crates that open radios has it from the start');
  assert.deepEqual([loose('native/rhai/tests/x.rs', 'use a;'), loose('native/rhai/tests/x.rs', 'let s = Soapy::load("");').length], [[], 1]);
  const js = (body) => loose('test/x.cjs', `const P = 'server/native/waveglass';\n${body}`);
  for (const body of ['spawn(P, args);', 'spawn(P, args, { stdio });', "spawn(P, args,\n  { env: { ...process.env, A: '1' } });", 'const env = { A: 1 };\nspawn(P, args, { env });']) {
    assert.ok(js(body).length && js(body).every((l) => /^test\/x\.cjs:[234]: /.test(l)), body);
  }
  for (const body of ['spawn(P, args,\n  { env: alone({ A: 1 }) });', 'const env = alone({ A: 1 });\nexecFileSync(P, args, { env, stdio });\nexecFileSync(P, args, { env: { ...env, B: 2 } });', "execFileSync('cc', ['-shared']);", '// spawn(P)', '/a/.exec(P)']) assert.deepEqual(js(body), [], body);
  assert.deepEqual(loose('test/y.cjs', 'spawn(chrome, args);'), [], 'another program is no radio');
});

test('a program started alone has no library, no module, no vendor\'s program and no server of this computer', () => {
  const shell = { HOME: '/home/a', PATH: '/bin', WAVEGLASS_SOAPYSDR: '/opt/real.so', WAVEGLASS_URL: 'http://radio.example:8073', WAVEGLASS_REMOTE_KEY: 'k', SOAPY_SDR_ROOT: '/opt', SOAPY_SDR_LOG_LEVEL: 'DEBUG', STATE_DIRECTORY: '/var/lib/waveglass' };
  const env = alone({}, shell);
  const { PATH, HOME, ...rest } = env;
  assert.deepEqual([HOME, rest], ['/home/a', NONE], 'nothing of the shell\'s radio is left');
  assert.deepEqual(PATH.split(':'), [join(ROOT, 'test/no-radio/bin'), '/bin']);
  assert.ok([NONE.WAVEGLASS_SOAPYSDR, NONE.SOAPY_SDR_ROOT, NONE.SOAPY_SDR_PLUGIN_PATH, NONE.WAVEGLASS_STATE].every((p) => p.startsWith('/nowhere')) && NONE.WAVEGLASS_DEVICE === 'driver=sim');
  assert.equal(alone({ WAVEGLASS_SOAPYSDR: '/tmp/soapy.so' }, shell).WAVEGLASS_SOAPYSDR, '/tmp/soapy.so', 'a suite names a library of its own');
  assert.ok(alone().PATH.endsWith(process.env.PATH));
});

test('every program a driver\'s record names is one that opens nothing', () => {
  const named = readdirSync(join(ROOT, 'drivers')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(read(`drivers/${f}`)).library).filter(Boolean).map((l) => l.command[0]);
  assert.ok(named.includes('hackrf_info'));
  for (const name of named) assert.match(execFileSync(name, { env: alone(), encoding: 'utf8' }), /the tests have no radio/, name);
});

test('a suite for a real device is meant, and one for the simulator asks nothing of another radio', async () => {
  assert.throws(() => meant('x', {}), /^Error: x opens a real device: say WAVEGLASS_REAL_RADIO=yes to mean it$/);
  meant('x', { WAVEGLASS_REAL_RADIO: 'yes' });
  assert.match(read('test/e2e.cjs'), /if \(MODE === 'live'\) meant\([\s\S]{1,120}if \(MODE === 'sim'\) await noRadio\(URL\);/);
  assert.ok(read('test/flipper-real.cjs').indexOf('\nmeant(') < read('test/flipper-real.cjs').indexOf("readdirSync('/dev')"), 'before it looks for one');
  let said = {};
  const asked = [];
  const server = createServer((q, r) => { asked.push(q.url); r.end(JSON.stringify(said)); });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const url = `http://127.0.0.1:${server.address().port}/`;
  try {
    await assert.rejects(simulated(url), /is no simulated radio \(it names no driver\)/);
    said = { driver: { id: 'rtlsdr' } };
    await assert.rejects(simulated(url), /is no simulated radio \(rtlsdr\): nothing is asked of it/);
    said = { driver: { id: 'sim' } };
    await simulated(url);
    assert.deepEqual([...new Set(asked)], ['/api/status']);
  } finally {
    server.close();
  }
});
