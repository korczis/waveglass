// The site in Czech (ADR 0004, scripts/i18n.mjs): what a message is, how a page's words are put in
// another language and its names, code and quotes left alone, and the build's refusal of a missing
// or an unused translation; then the Czech pages of dist/ themselves. Run after scripts/build.mjs.
//
//   NODE_V8_COVERAGE=<dir> node test/i18n.test.mjs   exit 0 every case held, 1 not
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';
import { loadKnowledge, texts } from '../scripts/knowledge.mjs';
import { complete, numbered, parse, raised, said, translateHtml, translatePage, translateSvg, translator } from '../scripts/i18n.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { fill, say } = globalThis.WaveglassI18n;
const cs = (messages, same = []) => translator(ROOT, 'cs', { messages, same });
let failures = 0;
const check = (name, fn) => { try { fn(); console.log(`ok   ${name}`); } catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message}`); } };

check('a number is a place in the message, so a derived figure may change', () => {
  assert.deepEqual(numbered('10 stations at 99.1 MHz, `rx=1`, PMR446'), { key: '{1} stations at {2} MHz, `rx=1`, PMR446', values: ['10', '99.1'] });
  const { t } = cs({ '{1} stations': { one: '{1} stanice', few: '{1} stanice', other: '{1} stanic' } });
  assert.deepEqual(['1 stations', '3 stations', '10 stations'].map(t), ['1 stanice', '3 stanice', '10 stanic']);
  assert.equal(fill({ other: '{2} z {1}' }, ['5', 'x'], 'cs'), 'x z 5', 'a form it lacks falls to other');
});

check('a word of the site and one of the knowledge base that read the same in English read the same in Czech', () => {
  const catalogue = JSON.parse(readFileSync(join(ROOT, 'i18n/cs.json'), 'utf8'));
  const clash = (own, c = catalogue) => { // what the site's catalogue says itself: numbers, forms and names that stay among it
    const site = translator(ROOT, 'cs', c);
    const has = (en) => { const { key } = numbered(en); return Object.hasOwn(c.messages, key) || c.same.includes(key); };
    return Object.entries(own).filter(([en, x]) => has(en) && site.t(en) !== x).map(([en, x]) => `${en}: ${site.t(en)}, ${x}`);
  };
  assert.deepEqual(clash(texts(loadKnowledge(ROOT))), []); // the knowledge base's would stand in both places
  assert.deepEqual(clash({ Channels: 'Počet kanálů', '2 bands': 'dvě' }), ['Channels: Kanály, Počet kanálů', '2 bands: 2 pásma, dvě']);
  assert.deepEqual(clash({ Log: 'Deník' }, { messages: {}, same: ['Log'] }), ['Log: Log, Deník']);
});

check('a name every object has is a name like any other, in the page too', () => {
  const page = { document: { documentElement: { lang: 'cs' }, getElementById: () => ({ textContent: '{"Read":"Číst"}' }) } };
  createContext(page);
  runInContext(readFileSync(join(ROOT, 'src/i18n.js'), 'utf8'), page);
  const { word, heard } = page.WaveglassI18n;
  assert.deepEqual(['Read', 'constructor', 'toString', '__proto__'].map(word), ['Číst', 'constructor', 'toString', '__proto__']);
  assert.equal(heard('valueOf'), 'valueOf');
});

check('a page\'s words are translated; its names, code, links and quotes stand', () => {
  const tr = cs({ 'Tune with <1>a request</1> to `x` at <2/>.': 'Na <2/> laďte <1>požadavkem</1> k `x`.', 'Read': 'Číst', 'Open it': 'Otevřít',
    'Filter {*}': 'Filtrovat: {*}', 'the rows': 'řádky', 'Level': 'Úroveň', 'Zone': 'Zóna' });
  const html = '<div aria-label="Read"><p>Tune with <a href="a/">a request</a> to <code>x</code> at <output>98.0</output>.</p>'
    + '<!-- note --><button title="Open it">Open it <svg viewBox="0 0 1 1"><path d="M0"/></svg></button><input placeholder="Filter the rows">'
    + '<span translate="no">Read</span><pre aria-label="Read">Read me</pre><b>98 MHz</b> <i>GET /api/x</i>'
    + '<script type="application/json" id="p">{"name":"Level","id":"Level","series":[{"name":"Level"}],"labels":{"a":"Level"},"n":1}</script>'
    + '<script type="application/json" translate="no">{"name":"Level"}</script><td data-sort-value="Zone">Zone</td></div>';
  assert.equal(translateHtml(html, tr.t), '<div aria-label="Číst"><p>Na <output>98.0</output> laďte <a href="a/">požadavkem</a> k <code>x</code>.</p>'
    + '<!-- note --><button title="Otevřít">Otevřít <svg viewBox="0 0 1 1"><path d="M0"/></svg></button><input placeholder="Filtrovat: řádky">'
    + '<span translate="no">Read</span><pre aria-label="Číst">Read me</pre><b>98 MHz</b> <i>GET /api/x</i>'
    + '<script type="application/json" id="p">{"name":"Úroveň","id":"Level","series":[{"name":"Úroveň"}],"labels":{"a":"Úroveň"},"n":1}</script>'
    + '<script type="application/json" translate="no">{"name":"Level"}</script><td data-sort-value="Zóna">Zóna</td></div>');
  assert.equal(tr.missing.size, 0, [...tr.missing].join());
  assert.equal(translatePage('<html><head><title>Read</title></head><body><p>Read</p></body></html>', tr.t),
    '<html><head><title>Read</title></head><body><p>Číst</p></body></html>', 'the head is written in the language already');
  assert.throws(() => parse('<p><b>x</p>'), /<\/p> closes <b>/);
  assert.throws(() => translateHtml('<p>One <a href="#">two</a></p>', cs({ 'One <1>two</1>': 'Jedna <2>dvě</2>' }).t), /names <2>dvě<\/2>, which its message does not hold/);
  assert.equal(translateHtml('<p>exactly `n` values</p>', cs({ 'exactly `n` values': 'přesně `n` hodnot' }).t), '<p>přesně `n` hodnot</p>');
});

check('a text is translated once: of two entries JSON keeps the last and says nothing', () => {
  const twice = (text) => { const all = [...text.matchAll(/^ {2}"((?:[^"\\]|\\.)*)":/gm)].map((m) => m[1]); return all.filter((k, i) => all.indexOf(k) !== i); };
  assert.deepEqual(twice('{\n  "Read": "Číst",\n  "a \\"b\\"": {\n   "one": "1"\n  },\n  "Read": "Čti"\n}'), ['Read']);
  assert.deepEqual(twice(readFileSync(join(ROOT, 'i18n/cs.json'), 'utf8')), []);
});

check('the build refuses a message without a translation, and a translation nothing says', () => {
  const tr = cs({ Used: 'Použité', Stale: 'Staré' }, ['SoapySDR']);
  assert.deepEqual(['Used', 'As JSON', '98 MHz', 'FFT', 'commit'].map(tr.t), ['Použité', 'As JSON', '98 MHz', 'FFT', 'commit']);
  assert.deepEqual(tr.messages(['Used', 'Nothing']), { Used: 'Použité', Nothing: 'Nothing' });
  assert.throws(() => complete(tr), (e) => /5 finding\(s\)/.test(e.message) && ['no translation: As JSON', 'no translation: commit', 'no translation: Nothing',
    'nothing says: Stale', 'nothing says: SoapySDR'].every((l) => e.message.includes(l)));
  const caps = cs({});
  assert.deepEqual(['SIMULATED', 'STEREO', 'ADS-B', 'HTTPS', 'HTTP POST', 'EVERY MODE'].map(caps.t).length, 6);
  assert.deepEqual([...caps.missing], ['SIMULATED', 'STEREO', 'EVERY MODE'], 'a long word in capitals is a word, an abbreviation is none');
  const lost = cs({ 'Take `x` of {1}': { few: 'Vezměte `x` z {1}', other: 'Vezměte z {1}' } });
  lost.t('Take `x` of 5');
  assert.throws(() => complete(lost), /1 finding\(s\)\s+keeps other marks \(\{1\}, not `x` \{1\}\): Take `x` of \{1\}/);
  // a drawing keeps its shapes; its words are translated, a missing one is named as a page's is
  const drawing = cs({ 'noise & {1} dB': 'šum & {1} dB' });
  assert.equal(translateSvg('<svg><path d="M0 0"/><text x="1">noise &amp; 3 dB</text><text>-20</text><text>pilot</text></svg>', drawing.t),
    '<svg><path d="M0 0"/><text x="1">šum &amp; 3 dB</text><text>-20</text><text>pilot</text></svg>');
  assert.deepEqual([...drawing.missing], ['pilot']);
  const en = translator(ROOT, 'en');
  assert.equal(en.t('Used'), 'Used');
  assert.equal(en.messages(['Used']), null);
  complete(en);
  assert.ok(translator(ROOT, 'xx').unused().length === 0, 'a language without a catalogue has nothing');
});

check('a script says its messages in the page\'s language, English when the page carries none', () => {
  assert.ok(said(ROOT, ['src/entity.js']).includes('{1} of {2} shown'));
  globalThis.document = { getElementById: () => null, documentElement: { lang: 'en' } };
  assert.equal(say('{1} of {2} shown', 1, 10), '1 of 10 shown');
  delete globalThis.document;
  // what a server and a Worker answer: found in their sources, told in the page's language, values too
  const answers = raised(ROOT, ['src/demo.js', 'src/dsp.js', 'native/radio/tuning.rs', 'native/radio/engine.rs', 'native/receiver.rs', 'native/server/worker.rs', 'native/server/gateway.rs', 'native/server/registry.rs', 'native/server/front.rs', 'native/server/entrance.rs']);
  for (const a of ['rate must be one of {1}', 'reconnecting: {1}', 'the server ended the IQ stream', 'freq must be within {1}..{2} Hz', 'the radio bridge {1} does not answer', 'too many tunes: at most {1} per second', 'this changed since: revision {1} is in force', 'managing the radios needs the admin key']) assert.ok(answers.includes(a), a);
});

check('a line of the log is no answer to a page, whichever macro writes it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-i18n-'));
  for (const macro of ['println!', 'say!', 'crate::say!', 'complain!']) {
    writeFileSync(join(dir, 'log.rs'), `${macro}("no relay: {}", why.unwrap_or("the service named none".into()));\nErr("this radio is busy".to_owned())\n`);
    assert.deepEqual(raised(dir, ['log.rs']), ['this radio is busy'], macro);
  }
  rmSync(dir, { recursive: true });
});

/** HTML without the elements marked translate="no", each to its own end tag: one may hold others of its name. */
function unquoted(html) {
  let out = html;
  for (let m; (m = /<(\w+)[^>]* translate="no"[^>]*>/.exec(out));) {
    let depth = 0;
    const end = [...out.slice(m.index).matchAll(new RegExp(`<(/?)${m[1]}\\b[^>]*>`, 'g'))].find((x) => { depth += x[1] ? -1 : 1; return depth === 0; });
    assert.ok(end || /^(?:input|img|br)$/.test(m[1]), `${m[0]} never ends`); // those hold nothing
    out = `${out.slice(0, m.index)} ${out.slice(m.index + (end ? end.index + end[0].length : m[0].length))}`;
  }
  return out;
}

check('every Czech page of dist/ is in Czech: its head, its body and the data its scripts draw', () => {
  assert.equal(unquoted('a<div translate="no"><div>b</div>c</div>d<p>e</p>'), 'a d<p>e</p>');
  const dir = join(ROOT, 'dist/cs');
  const pages = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.html'));
  assert.equal(pages.length, readdirSync(join(ROOT, 'dist'), { recursive: true }).filter((f) => f.endsWith('.html') && !f.startsWith('cs/')).length - 1,
    'one for every English page but the 404 page');
  for (const f of pages) {
    const html = readFileSync(join(dir, f), 'utf8');
    assert.match(html, /<html lang="cs">/, f);
    assert.match(html, /<script id="messages" type="application\/json"/, f);
    // words every English page has, and no Czech sentence
    const text = unquoted(html.slice(html.indexOf('<body')).replace(/<(script|pre|code)\b[\s\S]*?<\/\1>/g, ' ')).replace(/<[^>]+>/g, ' ');
    assert.doesNotMatch(text, /\b(?:the|with|which|and|its)\b/, `${f}: ${(/.{0,40}\b(?:the|with|which|and|its)\b.{0,40}/.exec(text) || [])[0]}`);
  }
});

console.log(failures ? `i18n: ${failures} failed` : 'i18n: all passed');
process.exit(failures ? 1 : 0);
