// The examples of ADR 0029 do what they say: the module of one's own holds the contract and is found by its
// frequency before the plan's own band, and the program reads a server's answers.
// Run: node --test test/module-example.test.mjs
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import '../src/bands.js';
import '../src/profiles.js';
import '../src/band-list.js';
import '../src/modules.js';

const at = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));
const json = (f) => JSON.parse(readFileSync(at(f), 'utf8'));
const { modules } = json('server/modules.json');
const { protocols } = json('server/protocols.json');
const { WaveglassBands: bands, WaveglassModules: of } = globalThis;

test('the module for a site holds the contract, promises no decoder, and is found by its frequency', async () => {
  const rhai = await bands.interpreter(readFileSync(at('src/wasm/rhai.wasm')));
  const { ok, error } = rhai(readFileSync(at('examples/bands/site-868.rhai'), 'utf8'));
  assert.equal(error, undefined);
  assert.deepEqual(bands.check(ok, json('server/band.schema.json')), []);
  const own = bands.complete('own-868-mhz-at-our-site', ok, globalThis.WaveglassProfiles.of(json('server/profiles.json').registry.profiles));
  assert.deepEqual([of.lacks(own, protocols), of.decoders(own, protocols)], [[], []]);
  for (const p of ok.parts) {
    const hz = ((p.from + p.to) / 2) * 1e6;
    assert.notEqual(of.resolve(modules, { freq: hz, listen: 0, rate: 0 }).band, null, 'the plan has a band there too');
    assert.deepEqual([of.resolve([own, ...modules], { freq: hz, listen: 0, rate: 0 }).band.id, of.resolve([own, ...modules], { freq: hz, listen: 0, rate: 0 }).name], [own.id, p.name]);
  }
});
test('the program says a line for each frequency, and what was refused', async () => {
  const server = createServer((q, r) => {
    const mhz = Number(new URL(q.url, 'http://x').searchParams.get('mhz'));
    let said;
    try { said = [200, of.told(modules, protocols, mhz)]; } catch (e) { said = [400, { error: e.message }]; }
    r.writeHead(said[0], { 'Content-Type': 'application/json' }).end(JSON.stringify(said[1]));
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const run = (...args) => new Promise((r) => { execFile(process.execPath, [at('examples/module.mjs'), ...args], (e, out, err) => r([e ? e.code : 0, out, err])); });
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.deepEqual(await run(`${base}/`, '121.5', '1090', '300'), [0, '121.5 MHz: Airband (channel Emergency), am, decoded: nothing\n'
    + `1090 MHz: ADS-B (channel ${of.told(modules, protocols, 1090).name}), ${of.told(modules, protocols, 1090).module.mode}, decoded: Mode S\n300 MHz: no module\n`, '']);
  assert.deepEqual(await run(base, 'air', '121.5').then(([code, out, err]) => [code, out.length > 0, err]), [1, true, 'air: mhz must be a number from 0.001 to 10000\n']);
  assert.deepEqual((await run()).slice(0, 2), [2, '']);
  server.close();
});
