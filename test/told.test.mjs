// The pages of the reference say what their records hold (rule project.no-thin-page): the gate over the built site, and
// what it must refuse: a value that is missing, another one, a field nobody decided about. Then what the pages are made
// of: the pictures, a schema as rows, the tuning of a channel, and an answer cut, compared and kept free of this computer.
// Run after scripts/build.mjs; the program itself is asked by scripts/answers.mjs --check.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASK, CALL, ask, differences, main as record, private_, stale, trimmed } from '../scripts/answers.mjs';
import { across, keyingSvg, placesSvg, spectrumSvg } from '../scripts/drawings.mjs';
import { bounds, centreOf, channelQuery, fields, inMhz, occupied, opening, panels, parameters, seen } from '../scripts/reference.mjs';
import { href, inBand, link, load, modulationOf, routes } from '../scripts/routes.mjs';
import { address, asked, quick, shortcuts } from '../scripts/ways.mjs';
import { translateHtml, translator } from '../scripts/i18n.mjs';
import { texts } from '../scripts/knowledge.mjs';
import { PRIVATE, TOLD, UNREAD, count, exposed, judge, kept, leaks, leaves, main, recordOf, told, untold, whole } from '../scripts/told.mjs';
import { articleSpecs } from '../scripts/guide-render.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const data = load(ROOT);
const r = routes(ROOT, data);
let failures = 0;
const check = (name, fn) => {
  try { fn(); console.log(`ok   ${name}`); }
  catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message}`); }
};
const checked = async (name, fn) => {
  try { await fn(); console.log(`ok   ${name}`); }
  catch (e) { failures += 1; console.log(`FAIL ${name}: ${e.message}`); }
};
const page = (path) => told(readFileSync(join(DIST, path, 'index.html'), 'utf8'));
const station = data.stations.find((s) => s.rds);
const at = `stations/${String(station.mhz).replace('.', '-')}-mhz`;

check('every value of every station, band, tool, operation, receiver of symbols, module and decision stands on its page, in each language', () => {
  const { findings, pages, values } = judge(DIST, ROOT);
  assert.deepEqual(findings, []);
  const kinds = ['station', 'band', 'driver', 'protocol', 'tool', 'operation', 'stage', 'feature', 'example', 'module', 'decision'];
  assert.equal(pages, 2 * r.entities.filter((e) => kinds.includes(e.kind) || (e.kind === 'mode' && e.data.table)).length);
  assert.ok(values > pages, `${values} values`);
  const [log, err] = [[], []];
  assert.equal(main(['--dist', DIST], { log: (x) => log.push(x), err: (x) => err.push(x) }), 0);
  assert.match(log[0], /stand on them/);
  assert.equal(main(['--dist', join(ROOT, 'docs')], { err: (x) => err.push(x) }), 1);
  assert.match(err[0], /the page is not built/);
});

check('a value that is gone, another value and a field nobody decided about are refused by name', () => {
  const good = page(at);
  assert.deepEqual(untold('station', station, good, data), []);
  assert.deepEqual(untold('station', { ...station, dbfs: -99 }, good, data), [`dbfs: "Level" says "${station.dbfs} dBFS", not "-99 dBFS"`]);
  assert.deepEqual(untold('station', { ...station, colour: 'red' }, good, data), ['colour is in the record, and neither on the page nor left out with a reason']);
  assert.match(untold('station', station, { ...good, facts: good.facts.filter(([l]) => l !== 'Tone') }, data).join(), /"Tone" is not on the page/);
  const band = data.bands.find((b) => b.plan.some((c) => c.about));
  const its = page(`bands/${band.id}`);
  assert.deepEqual(untold('band', band, its, data), []);
  assert.match(untold('band', { ...band, plan: [{ name: 'X', mhz: 1 }] }, its, data)[0], /the table channels has no row with "X", "1 MHz"/);
  // the two that stood on the site until 2026-12-31: every band said the span of the radio's first start
  assert.match(untold('band', { ...band, rate: 3e6 }, its, data)[0], /What the radio opens/);
});

check('a number inside another, a gain of another stage, limits the wrong way round and another key are refused', () => {
  assert.equal(whole('96.3 MHz', '6.3 MHz'), false);
  assert.equal(whole('96.3 MHz', '96'), false);
  assert.equal(whole('at 16.3 MHz and 6.3 MHz', '6.3 MHz'), true);
  assert.equal(whole('-9 dB', '9 dB'), false);
  const good = page(at);
  assert.match(untold('station', { ...station, mhz: Number(String(station.mhz).slice(1)) }, good, data)[0], /^mhz: "Frequency"/);
  assert.match(untold('station', { ...station, kind: 'am' }, good, data).join(), /"Sent as"/);
  const gained = data.bands.find((b) => b.gain && new Set(Object.values(b.gain)).size > 1);
  const [[a, x], [b, y]] = Object.entries(gained.gain);
  assert.match(untold('band', { ...gained, gain: { [a]: y, [b]: x } }, page(`bands/${data.bandId(gained)}`), data)[0], /Gain it asks for/);
  const parted = data.bands.find((q) => (q.parts || []).some((p) => p.from !== p.to));
  const turned = parted.parts.map((p) => ({ ...p, from: p.to, to: p.from }));
  assert.match(untold('band', { ...parted, parts: turned }, page(`bands/${data.bandId(parted)}`), data)[0], /the table parts has no row/);
  const keyed = data.operations.find((o) => o.method === 'put' && o.path === '/api/radios');
  const its = page('operations/put-api-radios');
  assert.deepEqual(untold('operation', keyed, its, data), []);
  assert.match(untold('operation', { ...keyed, summary: 'Another' }, its, data).join(), /"What it does".*"Key"/);
});

check('a module and a decision say all their records hold and nothing else: what is gone, changed or added is refused', () => {
  const entity = (key) => r.byKey.get(key);
  const html = (e, lang = '') => readFileSync(join(DIST, lang, e.path, 'index.html'), 'utf8');
  /** What is wrong with the page of an entity once its text is changed; a change that changes nothing is a broken test. */
  const spoilt = (e, from, to, lang = '', t = undefined) => {
    const was = html(e, lang);
    const now = was.replace(from, to);
    assert.notEqual(now, was, `${e.path}: ${from}`);
    return untold(e.kind, recordOf(e), told(now), data, t).join('\n');
  };
  const e = entity('module:native-server-jobs-rs');
  const m = recordOf(e);
  const its = told(html(e));
  assert.deepEqual(untold('module', m, its, data), []);
  const without = (more) => untold('module', { ...m, ...more }, its, data).join('\n');
  assert.match(without({ gives: [...m.gives.slice(1), { name: 'none_such', takes: '()', kind: 'function', says: '' }] }), /the table gives has no row that is exactly "none_such\(\)"/);
  assert.match(without({ uses: ['src/app.js'] }), /the table uses has no row that is exactly "src\/app\.js"/);
  assert.match(without({ tests: [{ file: m.test, cases: ['nobody checks this'] }] }), /the table cases has no row that is exactly "nobody checks this"[^]*"Its test" says/);
  assert.match(without({ opening: [{ text: 'Another thing.', drawn: false }] }), /the section words says/);
  assert.match(without({ why: 'nothing to prove', proofs: [] }), /"Its proof" says/);
  assert.match(without({ colour: 'red' }), /colour is in the record, and neither on the page/);
  // the heading, the first sentence, a count, a fact nobody asked for
  assert.match(spoilt(e, /(<h1[^>]*>)[\s\S]*?(<\/h1>)/, '$1src/app.js$2'), /the page is headed "src\/app.js"/);
  assert.match(spoilt(e, /(<\/h1>\s*<p[^>]*>)[\s\S]*?(<\/p>)/, '$1Another thing.$2'), /the page opens with "Another thing."/);
  assert.match(spoilt(e, `>${count(m.lines, 'line', 'lines')}<`, `>${m.lines + 1} lines<`), /"Its size" says/);
  assert.match(spoilt(e, /(\d+) cases?</, '99 cases<'), /"Its test" says/);
  assert.match(spoilt(e, /(\d+) statements? proven/, '99 statements proven'), /"Its proof" says/);
  assert.match(spoilt(e, '</dl>', '<dt>Its colour</dt><dd>red</dd></dl>'), /"Its colour" is on the page and in no record/);
  // a second heading, one that says another thing, words outside the sections and beside a table, what a search result and a card show
  assert.match(spoilt(e, '</h1>', '</h1><h2>It is finished</h2>'), /a heading that stands over no section/);
  assert.match(spoilt(e, '</main>', '<h1>It is finished</h1></main>'), /a heading that stands over no section/);
  assert.match(spoilt(e, '>What it is held to<', '>What it is proven to do<'), /the section held is headed "What it is proven to do"/);
  assert.match(spoilt(e, /(<\/h1>\s*<p[^>]*>[\s\S]*?<\/p>)/, '$1<p>It is finished.</p>'), /outside its sections the page says .*It is finished\./);
  assert.match(spoilt(e, '</main>', '<p>It is finished.</p></main>'), /outside its sections the page says/);
  assert.match(spoilt(e, /(<table id="uses"[\s\S]*?<\/table>)/, '$1<p>And all the rest.</p>'), /beside the table uses stands "Andalltherest/);
  // words beside the facts of a section, a table that lost all it had, and the record's data at another address
  for (const id of ['facts', 'held']) assert.match(spoilt(e, new RegExp(`(aria-labelledby="${id}-title"[\\s\\S]*?</dl>)`), '$1<p>It is finished.</p>'), new RegExp(`beside the facts of ${id} stands "It is finished\\."`));
  assert.match(spoilt(e, /(<table id="gives"[^>]*>)[\s\S]*?(<\/table>)/, '$1$2'), /the table gives has 0 rows/);
  assert.match(spoilt(e, /(href="[^"]*api\/modules\/)[^"]+(")/, '$1src-app-js.json$2'), /"As JSON" leads to api\/modules\/src-app-js\.json, not to api\/modules\/native-server-jobs-rs\.json/);
  assert.match(spoilt(e, /<title>[\s\S]*?<\/title>/, '<title>Another · waveglass</title>'), /the title of the page is "Another · waveglass"/);
  assert.match(spoilt(e, /(name="description" content=")[^"]*/, '$1Another thing.'), /the page is described as "Another thing\." \(description\)/);
  assert.match(spoilt(e, /(property="og:title" content=")[^"]*/, '$1Another'), /the page is called "Another" as og:title/);
  // the figure: how many arrows it says it has, where each neighbour has its own and where they stand by parts
  for (const x of [e, entity('module:src-app-js')]) assert.match(spoilt(x, /(<dt[^>]*>arrows<\/dt>\s*<dd[^>]*>(?:<output[^>]*>)?)\d+/, '$1' + 99), /its figure counts 99 arrows, not \d+/);
  // a row invented, a table gone, a section gone, a link that leads elsewhere, another file at the foot
  assert.match(spoilt(e, /(<table id="gives"[\s\S]*?)(<\/tbody>)/, '$1<tr><td>x</td><td>function</td><td></td></tr>$2'), /the table gives has a row the record does not give: "x"/);
  const part = (id) => new RegExp(`<section[^>]*aria-labelledby="${id}-title"[\\s\\S]*?</section>`);
  const shown = r.entities.find((x) => x.kind === 'module' && x.relations.feature.length);
  assert.match(spoilt(shown, part('features'), ''), /the table features has 0 rows[^]*the page has no section features/);
  assert.match(spoilt(e, part('words'), ''), /the page has no section words/);
  assert.match(spoilt(e, /(<table id="uses"[\s\S]*?href=")[^"]*modules\/[^"]*/, '$1../../modules/src-app-js/'), /the table uses has no row that is exactly[^]*leads to modules\/src-app-js\/, not to/);
  assert.match(spoilt(e, /(<table id="uses"[\s\S]*?)<a\b[^>]*>([\s\S]*?)<\/a>/, '$1$2'), /the table uses has no row that is exactly/);
  assert.match(spoilt(e, /(aria-labelledby="elsewhere-title"[\s\S]*?\/blob\/[^/]+\/)[^"]+/, '$1src/app.js'), /its foot leads to/);
  assert.match(spoilt(e, /(aria-labelledby="related-title"[\s\S]*?<a\b[^>]*href=")[^"]*/, '$1../../'), /Connected to leads to/);

  // a decision: its state is one word, its sections are its record's, and a sentence more is refused
  const of = r.entities.filter((x) => x.kind === 'decision');
  const full = entity('decision:0028-a-radio-has-a-job');
  assert.deepEqual(untold('decision', recordOf(full), told(html(full)), data), []);
  assert.match(spoilt(full, /(aria-labelledby="decision-title"[\s\S]*?<\/h2>[\s\S]*?>[^<]*?)[a-z]{4,}([^<]*<)/, '$1$2'), /the section decision says/);
  assert.match(spoilt(full, /(aria-labelledby="decision-title"[\s\S]*?)(<\/section>)/, '$1<p>It was rejected.</p>$2'), /the section decision says/);
  // what changed stands before what it changed, and a name too long for a title is cut as every page cuts it
  const sections = (x) => html(x).match(/<section[^>]*aria-labelledby="(?:since|context|decision)-title"[\s\S]*?<\/section>/g);
  const [first, second] = sections(full);
  assert.match(untold('decision', recordOf(full), told(html(full).replace(first, '@@').replace(second, () => first).replace('@@', () => second)), data).join('\n'), /its text stands in the order (?!since)[\w-]+, .*since.*, not since, /);
  assert.ok(of.some((x) => told(html(x)).title.endsWith('… · waveglass')));
  const open = of.find((x) => x.data.status === 'proposed');
  assert.match(spoilt(open, '>proposed<', '>accepted<'), /"State" says "accepted"/);
  assert.match(spoilt(open, '>Proposed on<', '>Decided on<'), /"Decided on" is on the page and in no record/);
  assert.match(spoilt(of.find((x) => x.data.sections.some((q) => q.body.includes('×'))), /(aria-labelledby="decision-title"[\s\S]*?)×/, '$1+'), /the section decision says/, 'a product is no sum');
  // a sign and a point are part of a number
  const at_ = (re) => of.find((x) => x.data.sections.some((q) => re.test(q.body)) && re.test(html(x)));
  assert.match(spoilt(at_(/\d\.\d+ (?:MHz|dB|s)\b/), /(aria-labelledby="(?:decision|consequences)-title"[\s\S]*?\d)\.(\d+ (?:MHz|dB|s)\b)/, '$1$2'), /the section \S+ says/);
  assert.match(spoilt(at_(/[±−]\d/), /(aria-labelledby="(?:decision|consequences|amendment[^"]*)-title"[\s\S]*?)[±−](\d)/, '$1$2'), /the section \S+ says/);
  // the Czech twin is compared with what the catalogue gives, not with nothing
  const { t } = translator(ROOT, 'cs', null, texts(data.knowledge));
  assert.deepEqual(untold('decision', recordOf(full), told(html(full, 'cs')), data, t), []);
  assert.match(spoilt(full, /(aria-labelledby="decision-title"[\s\S]*?<li>)[\s\S]*?(<\/li>)/, '$1Něco docela jiného.$2', 'cs', t), /the section decision says/);
  assert.match(spoilt(open, />navržen[^<]*</i, '>přijato<', 'cs', t), /says "přijato"/);
  assert.match(spoilt(full, '>přijato<', '>accepted<', 'cs', t), /"Stav" says "accepted"/, 'English where the catalogue has the word in Czech');
});

check('what a record says of its owner, a session or a home is on no page, in no data and in no index', () => {
  assert.deepEqual([count(1, 'line', 'lines'), count(2, 'line', 'lines')], ['1 line', '2 lines']);
  const said = {
    'the id of a session': ['in session 0a1b2c3d', '00000000-1111-2222-3333-444444444444'],
    'a file of keys at home': ['the key stands in ~/.netrc'],
    'a range of ports': ['UDP 10000-10100', 'ports 49152 to 65535', 'the ports between 10 000 and 10 100', 'from 10000 up to 10100 over UDP', 'porty 10000 až 10100', 'na portech od 10000 do 10100'],
    'words of the owner': ['The owner wrote: "make it so, and then again"', 'majitel napsal: „udelej to tak, a pak znovu“'],
    'a short word of the owner': ['clicks the owner hears as "nic"'],
    'a quotation word for word': ['as he said, verbatim', 'řekl to doslova'],
    'an option of a dialog': ['the papers (Recommended)', 'Články (doporučeno)', 'asked by AskUserQuestion'],
    'a folder of somebody\'s computer': ['cd /Users/somebody/dev', 'in /home/somebody'],
    'a quoted block in Czech': ['> melo by to byt tak, ale jinak'],
    'a quotation in Czech on an English page': ['He wrote "to je jedno, nech to tak" of it'],
    'an order of the owner': ['the owner\'s order of that day'],
    'how the owner decided': ['The owner answered the second', 'it was asked through the dialog', 'the owner\'s complaint of that day', 'The owner says: it looks dated', 'vlastnik odpověděl, že ano'],
    'something of the owner\'s home': ['the home network', 'behind the carrier\'s NAT', 'domaci sit'],
    'a place at home': ['the radio at home', 'radio doma', 'z domaciho pocitace'],
    'a hosted service by name': ['it runs at Gigalixir', 'through Cloudflare'],
  };
  const all = PRIVATE;
  assert.deepEqual(all.map((x) => x.what), Object.keys(said), 'each rule is tried');
  for (const [what, list] of Object.entries(said)) for (const x of list) assert.ok(exposed(x, 'en', all).some((y) => y.startsWith(`${what}: `)), `${what}: ${x}`);
  assert.deepEqual(exposed('The owner decided it, chose the first, accepted the cost and settles who may; it is the owner\'s to approve.', 'en', all), [], 'who decides is no secret');
  assert.deepEqual(exposed('to je jedno: "to je jedno, nech to tak"', 'cs'), [], 'a Czech page quotes in Czech');
  assert.deepEqual(exposed('The page says "no radio", and port 8790 answers its owner, 8790 or 8791; 10000 to 20000 Hz.', 'en', all), []);
  assert.deepEqual(leaks(DIST, r), []);
  // where a rule is asked only on some kinds of page: a guide may say where a radio stands, and the one who shares a device is an owner too
  assert.ok(all.filter((x) => x.in).length > 2 && all.filter((x) => x.in).every((x) => (x.in.includes('decision') || x.in.includes('rule')) && (x.in.includes('consultation') || x.in.includes('review'))));
  // over a site that leaks in each of the places it could
  const dir = mkdtempSync(join(tmpdir(), 'waveglass-leaks-'));
  const put = (name, text) => { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text); };
  const [d, m, feature] = ['decision', 'module', 'feature'].map((k) => r.entities.find((e) => e.kind === k));
  try {
    put(`cs/${m.path}index.html`, '<main><p>session 0a1b2c3d</p></main>');
    put(`api/decisions/${d.id}.json`, JSON.stringify({ sections: [{ body: 'the radio at home' }] }));
    put(`api/modules/${m.id}.json`, JSON.stringify({ says: 'reads ~/.netrc' }));
    put('api/index.json', '{}');
    put('api/guides.json', JSON.stringify([{ summary: 'ports 10000 to 10100' }]));
    put('guides/index.html', '<head><meta name="description" content="session 0a1b2c3d"><title>As he said, verbatim</title></head><main><p>Fine.</p></main>');
    put(`${feature.path}index.html`, '<main><button aria-label="The owner answered the second">Go</button></main>');
    put('search.json', JSON.stringify([['UDP 10000-10100']]));
    put('llms.txt', 'one line\nas he said, verbatim\n');
    put('server/entities.json', JSON.stringify({ a: 'session 0a1b2c3d' }));
    put(`${d.path}index.html`, '<title>The radio at home</title><main><p>The owner answered the second</p></main>');
    put('i18n/cs.json', readFileSync(join(ROOT, 'i18n/cs.json'), 'utf8'));
    assert.deepEqual(leaks(dir, r, dir).map((x) => x.split(': ').slice(0, 2).join(': ')).sort(), [`api/decisions/${d.id}.json: a place at home`, 'api/guides.json: a range of ports', 'guides/index.html: the id of a session', 'guides/index.html: a quotation word for word', `${feature.path}index.html: how the owner decided`, `api/modules/${m.id}.json: a file of keys at home`,
      `cs/${m.path}index.html: the id of a session`, `${d.path}index.html: a place at home`, `${d.path}index.html: how the owner decided`, 'llms.txt: a quotation word for word', 'search.json: a range of ports', 'server/entities.json: the id of a session'].sort());
    // the records are read themselves, so that nothing of it is written into one again; whose device a friend presses is no owner of this project
    assert.deepEqual(kept(ROOT), []);
    put('.ai/repo/adrs/0001-x.md', '---\ntitle: "The radio at home"\n---\n\nFine.\n\n- the owner\n  wrote it\n- session 0a1b2c3d\n');
    put('.ai/repo/adrs/0019-x.md', 'The owner answered there.\n');
    put('.ai/repo/adrs/README.md', 'The owner answered it.\n');
    // what was consulted before a decision is read too; an adviser's own answer is kept as it came, and may propose Czech words for the site
    put('docs/consensus/2026-01-01-x/owner.md', '# What the owner decided\n\nThe owner chose the first, so that it is fast.\n\n> melo by to byt rychle, ale\n> bez chyb\n\n| Asked | The answer |\n|---|---|\n| Which? | "The first (Recommended)" |\n');
    put('docs/consensus/2026-01-01-x/review-a.md', 'Its answer, verbatim: "to je jedno, nech to tak". It ran in /Users/somebody/dev.\n\nClicks the owner hears as "nic".\n');
    put('docs/consensus/2026-01-01-x/notes.txt', 'verbatim\n');
    // a rule may say that the owner ordered it, and when; not in which words
    put('.ai/repo/rules/project/a.v1.md', 'The owner\'s order of 2026-01-01.\n\nThe owner, 2026-01-01: "make it so, and then again"\n');
    const consulted = 'docs/consensus/2026-01-01-x';
    assert.deepEqual(kept(dir).map((x) => x.split(': ').slice(0, 2).join(': ')), [...['a place at home', 'how the owner decided', 'the id of a session'].map((x) => `.ai/repo/adrs/0001-x.md: ${x}`),
      `${consulted}/owner.md: a quoted block in Czech`, `${consulted}/owner.md: an option of a dialog`, `${consulted}/review-a.md: a folder of somebody's computer`, `${consulted}/review-a.md: a short word of the owner`, '.ai/repo/rules/project/a.v1.md: words of the owner', '.ai/repo/rules/project/a.v1.md: a short word of the owner']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

check('an example whose source, command, value or test is another one, and a module held by another proof, are refused', () => {
  const at = (kind, id) => page(`${kind}s/${id}`);
  const job = data.examples.find((x) => x.values && x.values.length > 3);
  const its = at('example', job.id);
  assert.deepEqual(untold('example', job, its, data), []);
  const other = (change) => untold('example', { ...job, ...change }, its, data).join();
  assert.match(other({ files: [{ ...job.files[0], text: `${job.files[0].text.trim()} // more` }] }), /^files: no block of code holds "\{" to copy$/);
  assert.match(other({ files: [{ ...job.files[0], file: 'examples/other.json' }] }), /^files: the page does not say "examples\/other\.json"$/);
  assert.match(other({ run: [{ does: 'Throw it away.', command: 'rm it' }] }), /run: the page does not say "Throw it away\."/);
  assert.match(other({ run: [{ does: '', command: 'rm it' }] }), /run: no block of code holds "rm it"/);
  assert.match(other({ values: [{ ...job.values[1], value: '1 MHz' }] }), /the table values has no row/);
  assert.match(other({ tests: [{ ...job.tests[0], name: 'another test' }] }), /the table tests has no row/);
  assert.match(other({ tests: job.tests.slice(1) }), /the table tests has a row the record does not give/);
  assert.match(other({ values: job.values.slice(1) }), /the table values has a row the record does not give: "Kind of job"/);
  const stage = data.stages.find((s) => (s.proven || []).some((h) => h.proof));
  const good = at('stage', stage.id);
  const held = stage.proven.find((h) => h.proof);
  assert.deepEqual(untold('stage', stage, good, data), []);
  assert.match(untold('stage', { ...stage, proven: [{ ...held, test: 'test/none.mjs' }] }, good, data).join(), /the table proven has no row that is exactly/);
  const cutName = (p) => ({ ...p, theorems: [{ ...p.theorems[0], name: p.theorems[0].name.slice(0, -1) }, ...p.theorems.slice(1)] });
  assert.match(untold('stage', { ...stage, proofs: stage.proofs.map(cutName) }, good, data).join(), /the table theorems has no row that is exactly/);
  assert.equal(whole('stays_sorted', 'stays'), false, 'a part of a name is another name');
});

check('what a page claims beyond its record is refused: a row, a theorem, a table, a test, and a link that leads elsewhere', () => {
  const html = (path) => readFileSync(join(DIST, path, 'index.html'), 'utf8');
  const stage = data.stages.find((s) => s.id === 'channel-filter');
  const job = data.examples.find((x) => x.values);
  const wrong = (kind, record, page_, change) => {
    const now = change(page_);
    assert.notEqual(now, page_, 'the page was changed');
    return untold(kind, record, told(now), data).join('\n');
  };
  const [stagePage, jobPage] = [html('stages/channel-filter'), html(`examples/${job.id}`)];
  const twice = (table, of = (row) => row) => (text) => text.replace(new RegExp(`(<table id="${table}"[\\s\\S]*?<tbody>)(<tr[\\s\\S]*?</tr>)`), (_, a, row) => `${a}${of(row)}${row}`);
  assert.deepEqual([untold('stage', stage, told(stagePage), data), untold('example', job, told(jobPage), data)], [[], []]);
  assert.match(wrong('stage', stage, stagePage, twice('proven', (row) => row.replaceAll('native/receiver.rs', 'native/invented.rs'))), /the table proven has a row the record does not give: "native\/invented\.rs"/);
  assert.match(wrong('stage', stage, stagePage, twice('proven')), /the table proven has 2 rows, the record 1/, 'the same row once more');
  assert.match(wrong('example', job, jobPage, twice('tests', (row) => row.replace(/>[^<]+<\/span><\/td>/, '>an invented test</span></td>'))), /the table tests has a row the record does not give: .*"an invented test"/);
  assert.match(wrong('example', job, jobPage, twice('values', (row) => row.replaceAll('Kind of job', 'Power'))), /the table values has a row the record does not give: "Power"/);
  const theorem = (text) => text.replace(/(<table id="theorems"[\s\S]*?<ul>)(<li>[\s\S]*?<\/li>)/, (_, a, li) => `${a}${li.replace(/>[^<>]+<\/a>/, '>all_is_well</a>')}${li}`);
  assert.match(wrong('stage', stage, stagePage, theorem), /the table theorems has a row the record does not give/);
  // a whole table where the record has nothing, on a stage and on a kind that has none
  const table = /<table id="proven"[\s\S]*?<\/table>/.exec(stagePage)[0];
  const bareStage = data.stages.find((s) => !s.proven);
  assert.match(wrong('stage', bareStage, html(`stages/${bareStage.id}`), (text) => text.replace('</main>', `${table}</main>`)), /^the table proven stands on the page, and the record has nothing for it$/);
  assert.match(wrong('station', station, html(at), (text) => text.replace('</main>', `${table}</main>`)), /the table proven stands on the page/);
  // the words are right and the link is not: another file, another line, another repository, no link
  const link = (from, to) => (text) => text.replace(from, to);
  assert.match(wrong('stage', stage, stagePage, link(/(<table id="proven"[\s\S]*?href="[^"]*\/)native-receiver-rs\/"/, '$1native-sim-rs/"')), /the table proven has no row that is exactly .*each linked to its place/);
  assert.match(wrong('stage', stage, stagePage, link(/(<table id="theorems"[\s\S]*?<ul>[\s\S]*?#L)\d+"/, '$11"')), /the table theorems has no row that is exactly/);
  assert.match(wrong('stage', stage, stagePage, link(/(<table id="proven"[\s\S]*?href="https:\/\/github\.com\/)korczis/, '$1another')), /the table proven has no row that is exactly/);
  assert.match(wrong('example', job, jobPage, link(/(<table id="tests"[\s\S]*?)<a [^>]*>([^<]*)<\/a>/, '$1$2')), /the table tests has no row that is exactly/);
});

check('a table of an article holds what its Markdown says, and the message of a mode what its station sends: no other row, and no table more', () => {
  const html = (path) => readFileSync(join(DIST, path, 'index.html'), 'utf8');
  const [stage, mode] = [data.stages.find((s) => s.id === 'symbols'), data.modes.find((m) => m.id === 'dqpsk')];
  const [article, message] = [html('stages/symbols'), html('modes/dqpsk')];
  const wrong = (kind, record, its, change) => { const text = change(its); assert.notEqual(text, its); return untold(kind, record, told(text), data).join('\n'); };
  assert.deepEqual([untold('stage', stage, told(article), data), untold('mode', mode, told(message), data)], [[], []]);
  assert.match(wrong('stage', stage, article, (x) => x.replace('<td class="px-3 py-2">200 Hz</td>', '<td class="px-3 py-2">900 Hz</td>')), /the table article-table-1 has no row that is exactly "10 ‰", "200 Hz"/);
  assert.match(wrong('stage', stage, article, (x) => x.replaceAll('article-table-2', 'article-table-3')), /the table article-table-3 stands on the page, and the record has nothing for it/);
  assert.match(wrong('stage', { ...stage, article: undefined }, article, (x) => `${x} `), /the table article-table-1 stands on the page, and the record has nothing for it/);
  const row = /(<table id="message-table"[\s\S]*?<tbody>)(<tr[\s\S]*?<\/tr>)/;
  assert.match(wrong('mode', mode, message, (x) => x.replace(row, '$1$2$2')), /the table message-table has \d+ rows, the record \d+/);
  assert.match(wrong('mode', mode, message, (x) => x.replace(row, '$1')), /the table message-table has no row that is exactly/);
});

check('a table that links an entity, a work or a file is right as it is drawn, in both languages, and a table in a block of code is none', () => {
  const stage = data.stages.find((s) => s.id === 'symbols');
  const ctx = { root: ROOT, data, r, repo: 'https://github.com/korczis/waveglass', revision: 'a'.repeat(40), link, href, ext: 'svg' };
  const of = (body, t) => { // its page, and what is wrong with it
    const article = { ...stage.article, body };
    const html = `<main>${articleSpecs({ path: 'stages/symbols/' }, article, ctx).map((s) => s.html).join('')}</main>`;
    const only = (page) => untold('stage', { article }, told(page), data, t).join('\n');
    return { html: t ? translateHtml(html, t) : html, only };
  };
  const { t } = translator(ROOT, 'cs', null, texts(data.knowledge));
  const cells = '| Table | Carrier loop |\n|---|---|\n| [QPSK](mode:qpsk) | [Carrier loop](stage:symbols), 10 ‰ and `code` |\n| $x^2$ | [the receiver](file:native/receiver.rs) |\n';
  for (const say of [undefined, t]) {
    const { html, only } = of(`## One\n\n${cells}`, say);
    assert.ok(html.includes('href="../../modes/qpsk/"'));
    assert.equal(only(html), '');
    assert.match(only(html.replace('../../modes/qpsk/', '../../modes/bpsk/')), /the table article-table-1 has no row that is exactly "QPSK"/);
    assert.match(only(html.replace('modules/native-receiver-rs/', 'modules/native-sim-rs/')), /the table article-table-1 has a row the record does not give/);
  }
  const code = of(`## One\n\n\`\`\`\n${cells}\`\`\`\n\n${cells}`);
  assert.equal((code.html.match(/<table/g) || []).length, 1);
  assert.equal(code.only(code.html), '');
  const bare = of(`## One\n\n\`\`\`\n${cells}\`\`\`\n`);
  assert.equal(bare.only(bare.html), '');
});

check('a false table beside the true one is refused, wherever its id stands, and so are English rows on a Czech page and another revision', () => {
  const html = (path) => readFileSync(join(DIST, path, 'index.html'), 'utf8');
  const stage = data.stages.find((s) => s.id === 'channel-filter');
  const its = html('stages/channel-filter');
  const wrong = (text, ...more) => { assert.notEqual(text, its, 'the page was changed'); return untold('stage', stage, told(text), data, ...more).join('\n'); };
  const table = /<table id="proven"[\s\S]*?<\/table>/.exec(its)[0];
  const lie = table.replaceAll('native/receiver.rs', 'native/invented.rs');
  assert.notEqual(lie, table);
  const before = (other) => its.replace(table, () => `${other}${table}`);
  // the last of two tables was the one that was read, so a false one before it passed (a reader, 2027-01-01)
  assert.equal(wrong(before(lie)), 'the table proven stands on the page more than once');
  assert.equal(wrong(before(table)), 'the table proven stands on the page more than once');
  assert.equal(wrong(before(lie.replace('<table id="proven"', '<table class="w-full" id="proven"'))), 'the table proven stands on the page more than once');
  assert.equal(wrong(before(lie.replace('<table id="proven"', '<table\n  id=\'proven\''))), 'the table proven stands on the page more than once');
  assert.equal(wrong(before(lie.replace('id="proven"', 'id="also-proven"'))), 'the table also-proven stands on the page, and the record has nothing for it');
  assert.equal(wrong(before(lie.replace('id="proven"', 'data-id="proven"'))), 'a table without an id stands on the page: nothing can tell what it claims');
  assert.match(wrong(its.replace(table, () => lie.replace('<table id="proven"', '<table class="w-full" id="proven"'))), /the table proven has a row the record does not give: "native\/invented\.rs"/);
  // the page in Czech with the tables of the English one: their rows, their columns
  const { t } = translator(ROOT, 'cs', null, texts(data.knowledge));
  const cs = html('cs/stages/channel-filter');
  const of = (text, id) => new RegExp(`<table id="${id}"[\\s\\S]*?</table>`).exec(text)[0];
  assert.deepEqual(untold('stage', stage, told(cs), data, t), []);
  const english = (id) => wrong(cs.replace(of(cs, id), () => of(its, id)), t);
  assert.match(english('theorems'), /the table theorems has no row that is exactly/);
  assert.match(english('proven'), /the table proven has a column called "Module", which is "Modul" in this language/);
  const bodies = cs.replace(of(cs, 'theorems').split('<tbody>')[1], () => of(its, 'theorems').split('<tbody>')[1]);
  assert.match(wrong(bodies, t), /the table theorems has a row the record does not give/);
  // a link to another state of the repository
  const [built] = told(its).revisions;
  assert.equal(built, readFileSync(join(DIST, 'revision.txt'), 'utf8').trim());
  assert.equal(wrong(its.replace(table, () => table.replace(built, 'old')), undefined, built), `a link leads to the revision old, and the page was built from ${built}`);
  assert.match(wrong(its.replaceAll(built, 'main'), undefined, built), /a link leads to the revision main/);
  for (const [kind, all] of Object.entries(UNREAD)) for (const [id, why] of Object.entries(all)) assert.ok(TOLD[kind] && why.length > 15, `${kind} ${id}`);
});

check('every reason for leaving a value out is written, and no rule stands for a field that no record has', () => {
  const items = { driver: data.drivers, protocol: data.protocols, station: data.stations, band: data.bands, tool: data.tools, operation: data.operations, mode: data.modes, stage: data.stages, feature: data.features, example: data.examples, module: r.entities.filter((e) => e.kind === 'module').map(recordOf), decision: r.entities.filter((e) => e.kind === 'decision').map(recordOf) };
  for (const [kind, rules] of Object.entries(TOLD)) {
    const has = new Set(items[kind].flatMap((x) => leaves(x, rules).map(([p]) => p)));
    for (const [path, rule] of Object.entries(rules)) {
      if (rule.reason !== undefined) assert.ok(rule.reason.length > 15, `${kind} ${path}`);
      // `plan[].width`, `tags` and `description` are the schema's, and no lab of a protocol's article is proven: no record has to use them today
      else assert.ok(has.has(path) || ['plan[].width', 'kind', 'labProofs'].includes(path), `${kind}: no record has ${path}`);
    }
  }
});

check('a station that is no carrier is not called one, and what takes no place in the spectrum has no width', () => {
  for (const s of data.stations.filter((x) => x.protocol)) {
    const text = readFileSync(join(DIST, `stations/${String(s.mhz).replace('.', '-')}-mhz/index.html`), 'utf8');
    assert.doesNotMatch(text, /unmodulated|bare carrier/, s.name);
  }
  assert.equal(occupied({ kind: 'cw' }), null);
  assert.equal(occupied({ kind: 'am', tone_hz: 700 }), 1400);
  assert.equal(occupied({ kind: 'nfm', deviation_hz: 2500, tone_hz: 1000 }), 7000);
  assert.equal(occupied({ kind: 'fm', deviation_hz: 40000, tone_hz: 880, pilot: true }), 199500);
  assert.equal(occupied({ kind: 'fm', deviation_hz: 40000, tone_hz: 880, pilot: true, rds: {} }), 213500);
  assert.equal(occupied({ kind: 'qpsk', symbol_rate: 4800, rolloff: 0.35 }), 6480);
});

check('a station belongs to a band by its limits or by the view the band opens', () => {
  const band = (id) => data.bands.find((b) => b.id === id);
  const by = (mhz) => data.stations.find((s) => s.mhz === mhz);
  assert.ok(inBand(band('gsm-900'), by(942.4)));
  assert.ok(inBand(band('fm-broadcast'), by(103.9)), 'in its limits, beyond the first view');
  assert.ok(!inBand(band('pmr446'), by(433.92)));
  assert.equal(modulationOf('dqpsk-pi4', data), 'pi4-dqpsk');
  assert.equal(modulationOf('qam-64', data), 'qam');
  assert.equal(modulationOf('none-such', data), undefined);
});

check('the link of every channel tunes a radio that receives it', () => {
  const { rates } = JSON.parse(readFileSync(join(ROOT, 'drivers/sim.json'), 'utf8'));
  let judged = 0;
  for (const b of data.bands) {
    const html = readFileSync(join(DIST, `bands/${b.id}/index.html`), 'utf8');
    for (const c of b.plan) {
      const q = channelQuery(b, c.mhz);
      const [f, sr] = [Number(q.f), q.sr];
      assert.ok(html.includes(`app/?${Object.entries(q).map(([k, v]) => `${k}=${v}`).join('&amp;')}`), `${b.id} ${c.name}`);
      assert.ok(rates.includes(sr * 1e6), `${b.id}: ${sr}`);
      assert.ok(Math.abs(c.mhz - f) <= 0.45 * sr, `${b.id} ${c.name}: outside the span`);
      if (b.width < b.rate / 2) assert.ok(Math.abs(c.mhz - f) * 1e6 >= b.width / 2 - 1, `${b.id} ${c.name}: on the radio's own spike`);
      else assert.ok(Math.abs(c.mhz - f) * 1e6 <= (b.rate - b.width) / 2 + 1, `${b.id} ${c.name}: cut by the edge`);
      assert.equal(q.listen, b.audible ? c.mhz : undefined);
      judged += 1;
    }
  }
  assert.ok(judged > 300, `${judged} channels`);
  assert.equal(centreOf({ mhz: 100, rate: 8e6, width: 12500 }, 102), 100);
  assert.equal(centreOf({ mhz: 100, rate: 8e6, width: 12500 }, 100), 99.5);
  assert.equal(centreOf({ mhz: 2437, rate: 20e6, width: 20e6 }, 2412), 2412, 'a signal as wide as the span');
  assert.equal(inMhz(446006250), '446.00625 MHz');
});

check('a schema as rows: what is needed, what a value may be, a schema inside itself', () => {
  const doc = { components: { schemas: { A: { type: 'object', required: ['n'], properties: { n: { type: 'integer', minimum: 1, maximum: 9, default: 2, description: 'How many' },
    c: { const: 'x' }, e: { enum: ['a', 'b'] }, more: { type: 'array', maxItems: 3, items: { $ref: '#/components/schemas/A' } }, by: { type: 'object', additionalProperties: { type: ['string', 'null'] } },
    one: { oneOf: [{ type: 'string' }] }, all: { allOf: [{ properties: { deep: { type: 'boolean' } } }] }, free: {} } } }, parameters: { p: { name: 'p', in: 'query' } } } };
  const rows = fields(doc, { $ref: '#/components/schemas/A' });
  assert.deepEqual(rows.map((f) => [f.path, f.type, f.needed]), [['n', 'integer', true], ['c', 'one value', false], ['e', 'string', false], ['more', 'array', false],
    ['by', 'object', false], ['by.*', 'string or null', null], ['one', 'one of several', false], ['all', 'object', false], ['all.deep', 'boolean', false], ['free', 'any', false]]);
  assert.deepEqual(rows[0].range, ['from 1', 'to 9', 'default 2']);
  assert.deepEqual(bounds({ enum: ['a', '', null] }), ['one of a, "", null']);
  assert.deepEqual(bounds({ const: 'x' }), ['always "x"']);
  assert.deepEqual(bounds({ maxItems: 3 }), ['at most 3 entries']);
  assert.deepEqual(parameters(doc, { parameters: [{ $ref: '#/components/parameters/p' }, { name: 'q' }] }).map((p) => p.name), ['p', 'q']);
  assert.deepEqual(parameters(doc, {}), []);
});

check('what a panel shows is what its own file says of it', () => {
  assert.equal(opening('// One thing. Another.\n(function'), 'One thing.');
  assert.equal(opening('// A line that goes\n// on here: so.\n// More.\ncode'), 'A line that goes on here: so.');
  assert.equal(opening('// No stop\ncode'), 'No stop');
  const all = [...new Set(data.bands.flatMap((b) => b.panels))];
  for (const [id, p] of Object.entries(panels(ROOT, all))) assert.ok(p.title && p.about.length > 30 && p.about.length < 260, `${id}: ${p.about}`);
});

check('the pictures: inside their frame, the station where the axis says, words beside them', () => {
  assert.deepEqual([across(5, 0, 10, 100), across(-5, 0, 10, 100), across(15, 0, 10, 100)], [50, 0, 100]);
  const db = seen(ROOT, data.stations, station.mhz - 0.5, 2e6);
  const top = db.indexOf(Math.max(...db.filter((_, i) => Math.abs(i - 512) > 4)));
  assert.ok(Math.abs((top + 0.5) / db.length - 0.75) < 0.05, `the station stands at three quarters, seen at ${top}`);
  const svg = spectrumSvg({ db, from: 98, to: 100, shaded: [{ from: 97, to: 99 }], marks: [99], label: 'a spectrum' });
  assert.match(svg, /role="img" aria-label="a spectrum"/);
  assert.match(svg, /<rect x="0" y="0" width="360"/);
  assert.match(svg, /M360 187V198/);
  const ys = [...svg.matchAll(/[ML][\d.]+ ([\d.-]+)/g)].map((m) => Number(m[1]));
  assert.ok(ys.every((y) => y >= 0 && y <= 200));
  assert.doesNotMatch(spectrumSvg({ db, from: 98, to: 100, label: '' }), /<rect|M360 187/);
  assert.equal((placesSvg([[1000, 0], [-1000, 0]], { label: 'two' }).match(/<circle/g) || []).length, 2);
  assert.match(placesSvg(Array(32).fill([0, 0]), { label: 'many' }), /cx="120" cy="120" r="4"/);
  assert.match(keyingSvg({ on: 3, every: 8, label: 'on and off' }), /V8H67.5V52H180/);
});

check('an answer is cut and says how much, compared by what it is made of, and names no computer', () => {
  const { value, cut } = trimmed({ db: [1, 2, 3, 4, 5], few: [1, 2, 3], text: 'x'.repeat(500), by: Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`k${i}`, {}])) });
  assert.deepEqual([value.db, value.few, value.text.length, Object.keys(value.by).length], [[1, 2], [1, 2, 3], 401, 2]);
  assert.deepEqual(cut, { db: 5, text: 500, by: 13 });
  assert.deepEqual(trimmed([1, 2, 3, 4, 5]).cut, { '.': 5 });
  assert.deepEqual(trimmed('y'.repeat(401)).cut, { '.': 401 });
  assert.deepEqual(trimmed(Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`k${i}`, {}]))).cut, { '.': 13 });
  assert.deepEqual(differences({ a: 1, b: null, c: [{ d: 1 }], e: 1, s: 's' }, { a: 2, b: 5, c: [{ d: 'x' }], f: 1, s: 1 }),
    ['the answer.e is gone', 'the answer.f is new', 'the answer.c[].d was number and is string', 'the answer.s was string and is number']);
  assert.deepEqual(differences([], [1]), []);
  const one = { operations: { 'get /a': { asked: {}, status: 200, type: 'application/json', answer: { a: 1 } }, 'get /b': { none: 'why' } }, tools: { t: { asked: {}, answer: 1 } } };
  assert.deepEqual(stale(one, one), []);
  assert.deepEqual(stale(one, { operations: { 'get /a': { asked: { x: 1 }, status: 400, type: 'text/plain', answer: {} }, 'get /b': { none: 'other' } }, tools: { u: {} } }),
    ['get /a: answered 200, now 400', 'get /a: was application/json, now text/plain', 'get /a: is asked something else', 'get /a: the answer.a is gone', 'get /b: whether it is shown changed', 't is gone', 'u is new']);
  assert.deepEqual(private_('at Attic-Host here', ['attic-host', 'elsewhere']), ['attic-host']);
});

check('the answers that the program gives from the files it carries are those files as they are now', () => {
  const { operations, tools } = data.answers;
  const now = JSON.parse(readFileSync(join(ROOT, 'server/entities.json'), 'utf8'));
  const { value, cut } = trimmed(now);
  assert.deepEqual([operations['get /api/entities'].answer, operations['get /api/entities'].cut], [value, cut], 'run node scripts/answers.mjs');
  const { asked: { kind, id }, answer } = tools.entity;
  assert.deepEqual(answer, trimmed(now.entities.find((x) => x.kind === kind && x.id === id)).value);
});

check('every operation and tool has its answer or says why none is shown, and what is asked of it is what it takes', () => {
  const { operations, tools } = data.answers;
  assert.deepEqual(Object.keys(operations).sort(), data.operations.map((o) => `${o.method} ${o.path}`).sort());
  assert.deepEqual(Object.keys(tools).sort(), data.tools.map((t) => t.name).sort());
  assert.deepEqual(Object.keys(ASK).filter((k) => !operations[k]), []);
  for (const o of data.operations) {
    const key = `${o.method} ${o.path}`;
    const { query = {}, path = {}, none } = ASK[key] || {};
    if (none) continue;
    const all = parameters(data.openapi, o);
    for (const k of [...Object.keys(query), ...Object.keys(path)]) assert.ok(all.some((p) => p.name === k), `${key} takes no ${k}`);
    assert.ok(operations[key].status < 300, `${key}: ${operations[key].status}`);
    assert.ok(o.responses[operations[key].status], `${key}: ${operations[key].status} is no answer the document knows`);
  }
  for (const [name, given] of Object.entries(CALL)) {
    const { properties, required = [] } = data.tools.find((t) => t.name === name).inputSchema;
    for (const k of [...Object.keys(given), ...required]) assert.ok(properties[k] && (k in given), `${name}: ${k}`);
  }
});

await checked('a program that ends, says nothing or never hears its air is an error, and none of it is left running', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'waveglass-told-'));
  const program = (name, text) => { const f = join(dir, name); writeFileSync(f, `#!${process.execPath}\n${text}`, { mode: 0o755 }); return f; };
  try {
    await assert.rejects(ask(join(dir, 'none')), /ENOENT/);
    await assert.rejects(ask(program('ends', 'process.exit(3);')), /the program ended \(3\)/);
    const pid = join(dir, 'pid');
    const mark = `require('fs').writeFileSync(${JSON.stringify(pid)}, String(process.pid));`;
    const over = () => assert.throws(() => process.kill(Number(readFileSync(pid, 'utf8')), 0), /ESRCH/);
    // the bound runs from the start of the program, so on a loaded computer it can end before the program has written its number:
    // then it is asked again with twice the time, and what it says is held each time
    const started = () => existsSync(pid) && readFileSync(pid, 'utf8') !== '';
    const silent = program('silent', `${mark} setInterval(() => {}, 1000);`);
    for (let within = 1500; !started(); within *= 2) {
      assert.ok(within <= 96000, 'the program never came so far as to write its number');
      await assert.rejects(ask(silent, { within }), new RegExp(`gave no address in ${within / 1000} s`));
    }
    over();
    rmSync(pid);
    // this one is answered only by a program that has written its number: it gives its address after that
    const deaf = program('deaf', `${mark} const s = require('http').createServer((q, r) => r.end('{}')); s.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:' + s.address().port));`);
    await assert.rejects(ask(deaf, { tries: 2 }), /the answers would be poorer/);
    over();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
await checked('the answers are written, compared, and refused with a word of this computer', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'waveglass-told-'));
  const file = join(dir, 'answers.json');
  const said = [];
  const { about: _, ...now } = data.answers;
  const run = (argv, more = {}) => record(argv, { log: (x) => said.push(x), err: (x) => said.push(x), file, asks: async () => now, words: ['no-such-word'], ...more });
  try {
    assert.equal(await run([]), 0);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), data.answers);
    assert.equal(await run(['--check', '--program', 'x']), 0);
    assert.equal(await run(['--check'], { asks: async () => ({ ...now, tools: {} }) }), 1);
    assert.match(said.at(-1), /is gone[\s\S]*run node scripts\/answers\.mjs/);
    assert.equal(await run([], { words: ['attic'] }), 1);
    assert.match(said.at(-1), /nothing is written/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // which device of the air sent last is chance: the names in its values are no difference, those beside them are
  assert.deepEqual(differences({ a: { values: { humidity: 1 } } }, { a: { values: { button: 1 } } }), []);
  assert.deepEqual(differences({ a: { x: 1 } }, { a: { y: 1 } }), ['the answer.a.x is gone', 'the answer.a.y is new']);
});

check('every part of the address the page reads is told, none that it does not, and every key', () => {
  const parts = address(readFileSync(join(ROOT, 'server/address.json'), 'utf8'));
  assert.deepEqual(parts.map((p) => p.key).filter((k) => !k.includes('<')).sort(), asked(ROOT));
  const app = readFileSync(join(ROOT, 'src/app.js'), 'utf8');
  const names = quick(JSON.parse(readFileSync(join(ROOT, 'server/profiles.json'), 'utf8')).profiles);
  const keys = shortcuts(app, names);
  assert.equal(keys.length, app.split('const SHORTCUTS = [')[1].split('\n  ];')[0].match(/\{ keys: /g).length);
  assert.deepEqual(keys.find((k) => k.names), { keys: ['1', '2', '3', '4', '5'], what: 'WFM, NFM, AM, USB, LSB', names: true });
  assert.throws(() => shortcuts('const SHORTCUTS = [\n    { keys: [\'x\'], run: 1 },\n  ];', []), /cannot be read/);
  const { tables } = page('api');
  assert.equal(tables.address.length, parts.length + 1);
  assert.equal(tables.keys.length, keys.length + 1);
});

process.exitCode = failures ? 1 : 0;
