// The page's own code as it ran in the browser test (rule project.new-code-tested): V8 block
// coverage of the page, and of every Worker it starts, mapped back to src/**/*.js.
//
// The build inlines each src/**/*.js verbatim (scripts/build.mjs inlineScripts), so an inline script
// is the file whose text it is. A Worker is built from functions of a file by their own source text
// (Function.prototype.toString; src/dsp.js, src/devices.js), so its script maps into that file where
// the text stands. Workers are reached over CDP: auto-attached paused, coverage started, then let run, and
// read every 200 ms until they end (a Worker's last 200 ms may be lost; any other run of the same
// line counts). A document's coverage is read before each page.goto and page.reload, since a
// navigation takes the old document's with it.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const v8lines = require('./v8lines.cjs');

const ROOT = path.join(__dirname, '..');
const SRC = fs.readdirSync(path.join(ROOT, 'src'), { recursive: true }).filter((n) => n.endsWith('.js'))
  .map((n) => ({ file: `src/${n.split(path.sep).join('/')}`, text: fs.readFileSync(path.join(ROOT, 'src', n), 'utf8') }));
// A long suite reads thousands of scripts (each question a test asks of the page is one) and every Worker
// five times a second, and the same texts come again and again. What a text is of is looked up once:
// asked anew each time, it kept the test's own clicks waiting past their limit on a slow runner.
const WHOLE = new Map(SRC.map((s) => [s.text.replace(/<\/script/gi, '<\\/script'), s]));
const places = new Map();
/** Where the text of a function stands: [file, offset] of its first place in each file that has it. */
function placesOf(text) {
  if (!places.has(text)) places.set(text, SRC.map((s) => [s, s.text.indexOf(text)]).filter(([, at]) => at >= 0));
  return places.get(text);
}

/** file -> painting (Int8Array over the file's text), merged across every script mapped into it. */
function absorb(paintings, source, functions) {
  // a whole file inlined as it is
  const whole = WHOLE.get(source);
  if (whole) {
    const p = v8lines.paint(source, functions);
    paintings.set(whole.file, paintings.has(whole.file) ? v8lines.merge(paintings.get(whole.file), p) : p);
    return;
  }
  // a Worker made of functions taken from a file: each of its outermost functions maps to where
  // that text stands, however the Worker's program puts them together
  const painted = v8lines.paint(source, functions);
  let end = 0;
  const spans = functions.map((f) => f.ranges[0]).filter((r) => r.endOffset - r.startOffset < source.length)
    .sort((x, y) => x.startOffset - y.startOffset || y.endOffset - x.endOffset);
  for (const { startOffset, endOffset } of spans) {
    if (startOffset < end) continue; // inside the one before
    end = endOffset;
    const text = source.slice(startOffset, endOffset);
    for (const [s, at] of placesOf(text)) {
      const into = paintings.get(s.file) || new Int8Array(s.text.length).fill(-1);
      for (let i = 0; i < text.length; i++) if (painted[startOffset + i] > into[at + i]) into[at + i] = painted[startOffset + i];
      paintings.set(s.file, into);
    }
  }
}

/** Start recording `page` and its Workers; `stop()` returns { 'src/x.js': {covered, uncovered} }. */
async function record(page) {
  await require('./ui-record.cjs').watch(page); // the controls beside the lines
  const paintings = new Map();
  await page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: true });
  const cdp = await page.context().newCDPSession(page);
  const workers = new Map(); // sessionId -> source
  let id = 0;
  const pending = new Map();
  const send = (sessionId, method, params = {}) => new Promise((resolve) => {
    const n = ++id;
    pending.set(n, { sessionId, resolve });
    cdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id: n, method, params }) }).catch(() => resolve(null));
  });
  const take = async (sessionId) => {
    const r = await send(sessionId, 'Profiler.takePreciseCoverage');
    for (const sc of (r && r.result && r.result.result) || []) {
      if (!sc.url.startsWith('blob:')) continue;
      if (!workers.get(sessionId)) {
        const src = await send(sessionId, 'Debugger.getScriptSource', { scriptId: sc.scriptId });
        workers.set(sessionId, (src && src.result && src.result.scriptSource) || '');
      }
      absorb(paintings, workers.get(sessionId), sc.functions);
    }
  };
  cdp.on('Target.receivedMessageFromTarget', (e) => {
    const msg = JSON.parse(e.message);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id).resolve(msg); pending.delete(msg.id); }
  });
  cdp.on('Target.attachedToTarget', async (e) => {
    if (e.targetInfo.type !== 'worker') return;
    workers.set(e.sessionId, '');
    await send(e.sessionId, 'Debugger.enable');
    await send(e.sessionId, 'Profiler.enable');
    await send(e.sessionId, 'Profiler.startPreciseCoverage', { callCount: true, detailed: true });
    await send(e.sessionId, 'Runtime.runIfWaitingForDebugger');
  });
  cdp.on('Target.detachedFromTarget', (e) => {
    workers.delete(e.sessionId);
    // a Worker that ended answers nothing more: whoever waits for it would wait for ever
    for (const [n, p] of pending) if (p.sessionId === e.sessionId) { pending.delete(n); p.resolve(null); }
  });
  await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: false });
  const reading = new Set(); // one that has not answered yet is not asked again
  const poll = setInterval(() => {
    for (const s of workers.keys()) {
      if (reading.has(s)) continue;
      reading.add(s);
      take(s).finally(() => reading.delete(s));
    }
  }, 200);
  // A document left behind takes its coverage with it: read it before every navigation.
  const flush = async () => {
    await Promise.all([...workers.keys()].map(take));
    for (const e of await page.coverage.stopJSCoverage()) if (e.source) absorb(paintings, e.source, e.functions);
  };
  // Read what ran so far and go on recording.
  const keep = async () => {
    await flush();
    await page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: true });
  };
  for (const name of ['goto', 'reload']) {
    const orig = page[name].bind(page);
    page[name] = async (...a) => { await keep(); return orig(...a); };
  }
  return {
    keep, // before a click that leaves the page: even a navigation the test aborts loses the counts
    async stop() {
      clearInterval(poll);
      await flush();
      const out = {};
      for (const s of SRC) {
        if (paintings.has(s.file)) out[s.file] = v8lines.lines(s.text, paintings.get(s.file));
      }
      return out;
    },
  };
}

/** The readings of several pages as one: a line that ran in any of them ran. */
function join(readings) {
  const all = {};
  for (const [f, { covered, uncovered }] of readings.flatMap((r) => Object.entries(r))) {
    const of = all[f] || (all[f] = { covered: new Set(), uncovered: new Set() });
    for (const n of covered) of.covered.add(n);
    for (const n of uncovered) of.uncovered.add(n);
  }
  const sorted = (set) => [...set].sort((a, b) => a - b);
  return Object.fromEntries(Object.entries(all).map(([f, { covered, uncovered }]) => [f, { covered: sorted(covered), uncovered: sorted(uncovered).filter((n) => !covered.has(n)) }]));
}

module.exports = { record, absorb, join };
