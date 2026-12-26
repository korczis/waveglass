// The list of the decoders other projects have (scripts/sources.mjs): the upstreams here are small
// repositories made for the test, so nothing of theirs is kept in this one and no network is needed.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test as check } from 'node:test'; // the name the existence matrix reads
import { fileURLToPath } from 'node:url';
import { bandsIn, count, dispose, findings, gather, keying, registered } from '../scripts/sources.mjs';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const json = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const none = { covers: {}, out: {} };

/** Repositories in the shape of the upstreams, and the pins that name their commits. */
function upstreams(change = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'upstreams-'));
  const device = (symbol, modulation) => `r_device const ${symbol} = {\n        .modulation  = ${modulation},\n        .decode_fn = &x,\n};\n`;
  const files = {
    rtl_433: {
      'include/rtl_433_devices.h': '#define DEVICES \\\n    DECL(plain) \\\n    DECL(pair_a) \\\n    DECL(pair_b) \\\n    DECL(tyre) \\\n    DECL(new_template) \\\n\n#define DECL(name) extern r_device const name;\n',
      'src/devices/plain.c': `/* sends on 868.3 MHz */ "Plain-T"\n${device('plain', 'OOK_PULSE_PPM')}${device('unlisted', 'OOK_PULSE_PPM')}`,
      'src/devices/pair-1.2.c': device('pair_a', 'FSK_PULSE_PCM') + device('pair_b', 'OOK_PULSE_MANCHESTER_ZEROBIT'),
      'src/devices/tpms_tyre.c': device('tyre', 'FSK_PULSE_PCM'),
    },
    flipper: {
      'lib/subghz/protocols/gate.c': '.type = SubGhzProtocolTypeStatic, SubGhzProtocolFlag_433 | SubGhzProtocolFlag_AM',
      'lib/subghz/protocols/hop_ping.c': '.type = SubGhzProtocolTypeDynamic, SubGhzProtocolFlag_433 | SubGhzProtocolFlag_868 | SubGhzProtocolFlag_FM',
      'lib/subghz/protocols/raw.c': '.type = SubGhzProtocolTypeRAW',
      'lib/subghz/protocols/base.c': 'helpers',
    },
    mayhem: { 'fw/fprotos/s-hopping.hpp': 'x', 'fw/fprotos/s-gate.hpp': 'x', 'fw/fprotos/c-car.hpp': 'x', 'fw/fprotos/w-wind.hpp': 'at 433.92MHz' },
    tests: { 'tests/a/g001_433.92M_250k.json': '{"model" : "Plain-T"}\n', 'tests/b/none.json': '' },
    ...change,
  };
  const pins = { upstreams: {} };
  for (const [name, tree] of Object.entries(files)) {
    for (const [f, text] of Object.entries(tree)) { mkdirSync(dirname(join(dir, name, f)), { recursive: true }); writeFileSync(join(dir, name, f), text); }
    const git = (...a) => execFileSync('git', ['-C', join(dir, name), '-c', 'user.name=t', '-c', 'user.email=t@example.org', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    git('init', '-q'); git('add', '.'); git('commit', '-qm', 'x');
    pins.upstreams[name === 'tests' ? 'rtl_433_tests' : name] = { commit: git('rev-parse', 'HEAD').trim() };
  }
  return { dir, pins };
}

check('the bands a text names, and the keying a decoder registers', () => {
  assert.deepEqual(bandsIn('433.92 MHz, 433.42MHz, 868M, 915 mhz, 100 MHz, 4339 MHz, model 433'), ['433', '868', '915']);
  assert.deepEqual([keying('OOK_PULSE_PWM'), keying('FSK_PULSE_MANCHESTER_ZEROBIT'), keying('LORA'), keying('')],
    [{ keying: 'ook', coding: 'pwm' }, { keying: 'fsk', coding: 'manchester-zerobit' }, { keying: 'lora' }, { keying: 'other' }]);
});

check('the clones are read at their pins: each decoder once, with its bands and where they are stated', () => {
  const { dir, pins } = upstreams();
  try {
    const got = Object.fromEntries(gather(dir, pins).map((e) => [e.id, e]));
    assert.deepEqual(Object.keys(got), ['flipper:gate', 'flipper:hop_ping', 'mayhem:c-car', 'mayhem:s-gate', 'mayhem:s-hopping', 'mayhem:w-wind', 'rtl_433:pair_a', 'rtl_433:pair_b', 'rtl_433:plain', 'rtl_433:tyre']);
    assert.deepEqual([got['rtl_433:plain'].bands, got['rtl_433:plain'].evidence], [['433', '868'], ['source', 'recordings']]);
    assert.deepEqual([got['rtl_433:pair_a'].keying, got['rtl_433:pair_b'].coding, got['rtl_433:tyre'].of], ['fsk', 'manchester-zerobit', 'a tyre sensor']);
    assert.deepEqual([got['flipper:hop_ping'].of, got['flipper:hop_ping'].keying, got['mayhem:c-car'].of], ['a rolling code', 'fsk', 'a car key']);
    assert.deepEqual([got['mayhem:s-gate'].bands, got['mayhem:s-gate'].evidence, got['mayhem:w-wind'].evidence], [['433'], ['its twin in flipper'], ['source']]);
    pins.upstreams.flipper.commit = '0'.repeat(40);
    assert.throws(() => gather(dir, pins), /flipper stands at .*pins 0000/);
  } finally { rmSync(dir, { recursive: true }); }
});

check('a decoder that is listed and nowhere registered, and a recording that is not there, stop the reading', () => {
  const lost = upstreams({ rtl_433: { 'include/rtl_433_devices.h': '    DECL(ghost) \\\n', 'src/devices/a.c': '' } });
  const bare = upstreams();
  try {
    assert.throws(() => gather(lost.dir, lost.pins), /lists ghost, and no file registers them/);
    rmSync(join(bare.dir, 'tests/tests/b/none.json'));
    assert.throws(() => gather(bare.dir, bare.pins), /none\.json is not checked out/);
  } finally { rmSync(lost.dir, { recursive: true }); rmSync(bare.dir, { recursive: true }); }
});

check('what becomes of a decoder has one reason, and being covered is not being verified', () => {
  const e = (more) => ({ id: 'u:x', keying: 'ook', bands: ['433'], ...more });
  const is = (x, decisions = none, records = []) => dispose(x, decisions, records);
  assert.deepEqual(is(e()), { eligibility: 'eligible', reason: 'needs a specification that is not the GPL source', implementation: 'not_started' });
  assert.match(is(e({ keying: 'fsk' })).reason, /needs a receiver of fsk/);
  assert.deepEqual([is(e({ bands: ['868'] })).reason, is(e({ bands: [] })).eligibility, is(e({ of: 'a car key' })).eligibility], ['states 868 MHz only', 'reference_only', 'out_of_scope']);
  assert.equal(is(e(), { covers: {}, out: { why: ['u:x'] } }).reason, 'why');
  const covers = { covers: { 'u:x': 'ours' }, out: {} };
  assert.deepEqual(is(e(), covers, [{ id: 'ours' }]), { eligibility: 'eligible', implementation: 'implemented', covers: 'ours', verification: 'synthetic_tested' });
  assert.equal(is(e(), covers, [{ id: 'ours', verification: 'reference_tested' }]).verification, 'reference_tested');
});

check('a decision about nothing, or two about one decoder, is refused', () => {
  const entries = [{ id: 'u:x' }, { id: 'u:x' }];
  const says = findings(entries, { covers: { 'u:x': 'ours', 'u:y': 'none' }, out: { why: ['u:x', 'u:z'] } }, [{ id: 'ours' }]).join(' | ');
  for (const like of [/two decoders have one id/, /covers u:y, which no upstream has/, /covered by none, which is no protocol/, /both covers and leaves out u:x/, /leaves out u:z/]) assert.match(says, like);
});

check('the kept list is current, says its numbers from its own rows, and a stale one is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sources-'));
  const run = (...a) => spawnSync(process.execPath, [join(dir, 'scripts/sources.mjs'), ...a], { encoding: 'utf8' });
  try {
    for (const f of ['scripts/sources.mjs', 'protocols/sources', 'protocols/captures.json', 'server/protocols.json']) cpSync(join(root, f), join(dir, f), { recursive: true });
    assert.equal(run('--check').status, 0, run('--check').stderr);
    const at = join(dir, 'protocols/sources/inventory.json');
    const kept = readFileSync(at, 'utf8');
    writeFileSync(at, kept.replace('"eligible_covered":', '"eligible_covered": 1'));
    assert.match(run('--check').stderr, /is stale/);
    assert.equal(run().status, 0);
    assert.equal(readFileSync(at, 'utf8'), kept, 'written again as it was');
    const decisions = JSON.parse(readFileSync(join(dir, 'protocols/sources/decisions.json'), 'utf8'));
    decisions.covers['rtl_433:nobody'] = 'wh2';
    writeFileSync(join(dir, 'protocols/sources/decisions.json'), JSON.stringify(decisions));
    assert.match(run().stderr, /covers rtl_433:nobody, which no upstream has/);
  } finally { rmSync(dir, { recursive: true }); }
  const { decoders, counts } = json('protocols/sources/inventory.json');
  assert.deepEqual(count(decoders, json('server/protocols.json').protocols), counts);
  assert.equal(Object.values(counts.by_eligibility).reduce((a, b) => a + b), decoders.length);
});
