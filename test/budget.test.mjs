// The time limits of one call are the ones proofs/Waveglass/Budget.lean reasons about. Run: node --test test/budget.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const found = (f, re, per = 1) => { const m = re.exec(read(f)); assert.ok(m, `${re} is not in ${f}`); return Number(m[1]) / per; };

test('the proof is about the limits the code has', () => {
  const code = {
    relayKey: found('native/server/remote.rs', /relay: s\((\d+)\)/),
    stun: found('native/server/remote.rs', /stun: s\((\d+)\)/),
    gather: found('native/server/remote.rs', /gather: s\((\d+)\)/),
    connect: found('native/server/remote.rs', /connect: s\((\d+)\)/),
    answer: found('native/server/rendezvous.rs', /answer: s\((\d+)\)/),
    gateCall: found('native/server/gate.rs', /call: s\((\d+)\)/),
    pageOpen: found('src/remote.js', /const OPEN_MS = (\d+)/, 1000),
    pageCall: found('src/remote.js', /const CALL_MS = (\d+)/, 1000),
  };
  const proof = Object.fromEntries([...read('proofs/Waveglass/Budget.lean').matchAll(/^def (\w+) : Nat := (\d+)/gm)].map((m) => [m[1], Number(m[2])]));
  assert.deepEqual(proof, code);
});
