// The gate of rule project.devices-are-data refuses what it must. Run: node test/devices.test.mjs
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findings, main } from '../scripts/devices.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'wg-devices-'));
const put = (f, text) => { mkdirSync(join(tmp, dirname(f)), { recursive: true }); writeFileSync(join(tmp, f), text); };
try {
  assert.deepEqual(findings(ROOT).found, [], 'this page names no product');
  for (const product of ['hackrf', 'flipper', 'rtl-sdr']) assert.ok(findings(ROOT).products.includes(product), product);
  put('drivers/roof.json', '{ "label": "Zorp-7 receiver", "browser": [{ "api": "usb", "code": "quux" }] }');
  put('drivers/sim.json', '{ "label": "Simulated radio", "browser": [{ "api": "page" }] }');
  put('src/index.html', '<p>A simulated radio</p>\n<script data-inline-src="./quux/view.js"></script>\n');
  put('src/quux/view.js', "g.WaveglassDrivers.push({ code: 'quux', api: 'usb', make });\n");
  put('src/quux/wire.js', '// the quux speaks so\n');
  put('src/app.js', 'const a = 1;\n');
  assert.deepEqual(findings(tmp), { products: ['quux', 'roof', 'zorp-7'], files: 2, mute: [], found: [] });
  assert.equal(main(['--root', tmp]), 0);
  put('src/app.js', "const a = 1;\n$('btn-quux').textContent = 'Connect';\n// for the ZORP-7\n");
  assert.deepEqual(findings(tmp).found, ['src/app.js:2: quux', 'src/app.js:3: ZORP-7']);
  assert.equal(main(['--root', tmp]), 1);
  put('src/app.js', 'const a = 1;\n');
  put('drivers/lost.json', '{ "label": "Lost", "browser": [{ "api": "serial", "code": "quux" }] }');
  assert.deepEqual(findings(tmp).mute, ['drivers/lost.json: serial by quux'], 'the code is there, for another way');
  assert.equal(main(['--root', tmp]), 1);
  console.log('devices: all passed');
} finally { rmSync(tmp, { recursive: true }); }
