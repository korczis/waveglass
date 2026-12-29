// No test opens a radio, whatever is plugged in or answers on the network. A suite that starts the server's program
// gives it `alone({ … })` as its environment: what the shell says of a radio is forgotten, and there is no library,
// no module of the real one (its remote module looks for radios on the network), no vendor's program, no state and no
// server of this computer (test/no-radio/env.json, which the Rust tests read too). What the suite names itself stands:
// a library made of native/radio/tests/soapy.c, a state of its own. test/no-radio.test.mjs refuses a start without it.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const NONE = JSON.parse(fs.readFileSync(path.join(__dirname, 'no-radio/env.json'), 'utf8'));
const BIN = path.join(__dirname, 'no-radio/bin');

/** The environment of a program that reaches no radio, with what the suite says itself. */
exports.alone = (own = {}, shell = process.env) => {
  const kept = Object.entries(shell).filter(([k]) => !/^(?:WAVEGLASS_|SOAPY_SDR_)/.test(k) && k !== 'STATE_DIRECTORY');
  return { ...Object.fromEntries(kept), PATH: [BIN, shell.PATH].filter(Boolean).join(path.delimiter), ...NONE, ...own };
};

/** The two suites that are for a real device are asked for by name and by this: nobody runs one among the others. */
exports.meant = (what, shell = process.env) => {
  if (shell.WAVEGLASS_REAL_RADIO !== 'yes') throw new Error(`${what} opens a real device: say WAVEGLASS_REAL_RADIO=yes to mean it`);
};

/** Refuses a server whose radio is not the simulated one, before anything is asked of it but its status. */
exports.simulated = async (url) => {
  const res = await fetch(new URL('/api/status', url), { signal: AbortSignal.timeout(15000) });
  const { driver } = await res.json();
  if (!driver || driver.id !== 'sim') throw new Error(`${url} is no simulated radio (${driver ? driver.id : 'it names no driver'}): nothing is asked of it`);
};
