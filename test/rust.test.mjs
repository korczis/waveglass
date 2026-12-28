// node test/rust.test.mjs: the facts the site takes from the server's Rust source (scripts/rust.mjs).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { constant, find, modes } from '../scripts/rust.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(join(tmpdir(), 'waveglass-rust-'));
mkdirSync(join(dir, 'native'));
writeFileSync(join(dir, 'native/a.rs'), 'pub const N: u32 = 19_000;\nconst HEX: u32 = 0x5B9;\npub(crate) const L: [u32; 2] = [\n    0x0FC, 1_024,\n];\n'
  + 'pub const D: Duration = Duration::from_secs(7);\nconst S: &str = "x";\n');
writeFileSync(join(dir, 'native/receiver.rs'), '');
assert.deepEqual(['N', 'HEX', 'L', 'D'].map((n) => constant(dir, 'native/a.rs', n)), [19000, 0x5b9, [0xfc, 1024], 7]);
assert.throws(() => constant(dir, 'native/a.rs', 'GONE'), /native\/a\.rs: cannot read GONE/);
assert.throws(() => constant(dir, 'native/a.rs', 'S'), /S is no number: "x"/);
assert.throws(() => find(dir, 'native/a.rs', /nothing/, 'the idle time'), /cannot read the idle time/);
assert.throws(() => modes(dir), /server\/profiles\.json/);
const ids = modes(ROOT).map((m) => m.id);
assert.deepEqual(ids.slice(0, 7), ['wfm', 'nfm', 'am', 'usb', 'lsb', 'analog-fm-citizens-band', 'analysis-spectrum']);
assert.ok(ids.includes('qpsk'), 'a receiver of symbols is a mode too');
rmSync(dir, { recursive: true });
console.log('rust: all passed');
