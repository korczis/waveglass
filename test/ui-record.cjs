// What test/ui-probe.js saw in a suite's pages, written beside the suite's coverage reading:
// WG_COVERAGE=test/.out/cov-x.json gives test/.out/cov-x.ui.json. scripts/ui-tested.mjs judges them together.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PROBE = fs.readFileSync(path.join(__dirname, 'ui-probe.js'), 'utf8').replace(/^(\/\/.*\n)+/, '');
const seen = {}; // what -> key -> true once a test used it
const watched = new WeakSet();
let rules = null;

async function readRules() {
  require('../src/bands.js');
  const host = await globalThis.WaveglassBands.interpreter(fs.readFileSync(path.join(ROOT, 'src/wasm/rhai.wasm')));
  const { ok, error } = host.call({ op: 'record', source: fs.readFileSync(path.join(ROOT, 'ui/tested.rhai'), 'utf8'), bases: {} });
  if (error) throw new Error(`ui/tested.rhai:${error.line}:${error.column}: ${error.message}`);
  return ok;
}

/** The commit dist/ was built from; a page that names another one is not judged. */
const build = () => { const f = path.join(ROOT, 'dist', 'revision.txt'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim() : ''; };

function saw(what, key, how) {
  const of = seen[what] || (seen[what] = {});
  of[key] = of[key] || how === 'used';
}

async function watchContext(context) {
  if (watched.has(context)) return;
  watched.add(context);
  await context.exposeBinding('__uiSaw', (_, what, key, how) => saw(what, key, how));
  await context.addInitScript({ content: `(${PROBE.trim().replace(/;$/, '')})(${JSON.stringify(rules)});` });
}

/** From now on every page of this browser is watched, those a suite opens later too. */
async function watch(page) {
  rules = rules || { ...await readRules(), build: build() };
  const browser = page.context().browser();
  await watchContext(page.context());
  if (watched.has(browser)) return;
  watched.add(browser);
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...a) => { const c = await newContext(...a); await watchContext(c); return c; };
  browser.newPage = async (...a) => { const c = await browser.newContext(...a); const p = await c.newPage(); p.on('close', () => c.close().catch(() => {})); return p; };
}

process.on('exit', () => {
  const out = process.env.WG_COVERAGE;
  if (!out || !Object.keys(seen).length) return;
  try {
    fs.mkdirSync(path.dirname(out), { recursive: true }); // a suite that takes no picture made no folder
    fs.writeFileSync(out.replace(/\.json$/, '.ui.json'), JSON.stringify(seen, Object.keys(seen).concat(...Object.values(seen).map(Object.keys)).sort(), 1));
  } catch (e) {
    console.error(`ui-record: the reading is lost: ${e.message}`);
    process.exitCode = 1; // a suite that passed and left no reading has not passed
  }
});

module.exports = { watch, readRules, seen };
