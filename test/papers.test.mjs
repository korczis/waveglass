// The articles that are papers (scripts/papers.mjs, rule project.articles-are-papers): their
// mathematics, literature and labs, and the list of those still to be written, which only shrinks.
// Run: node --test test/papers.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { articleSpecs, guideSpecs } from '../scripts/guide-render.mjs';
import { CARRIERS, loadArticles, loadGuides, loadWritten, parseGuide } from '../scripts/guides.mjs';
import { siteModels } from '../scripts/pages.mjs';
import { PAPERS, loadPapers } from '../scripts/families.mjs';
import { BASELINE, PAPER, citation, citations, equation, judge, lacks, linksOf, math, parts, referencesSpec, shown, trunkBaseline, withReferences, within, wordsOf, works, writeReferences } from '../scripts/papers.mjs';
import { KINDS, href, link, load, routes } from '../scripts/routes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const known = works(ROOT);
const guides = loadGuides(ROOT);
const site = load(ROOT);
const at = { root: ROOT, data: site, r: routes(ROOT, site), repo: 'https://example.test/r', revision: 'a'.repeat(40), link, href, ext: 'svg' };
/** An article as the parts of its page. */
const drawn = (a) => articleSpecs({ path: 'guides/x/', data: a }, { path: 'x.md', ...a }, at);
const articles = loadArticles(ROOT);

test('every article is a paper or stands in the list of those to be written, which only shrinks', () => {
  assert.deepEqual(judge(articles, JSON.parse(readFileSync(join(ROOT, BASELINE), 'utf8')), trunkBaseline(ROOT), drawn), []);
});
test('what is not a paper is told what it lacks, and the list cannot hide one', () => {
  const thin = { path: 'docs/a/x.md', body: '## One\n\nTwo words.' };
  const whole = guides.find((g) => g.meta.id === 'principle');
  assert.deepEqual(lacks(whole, drawn(whole)), []);
  assert.deepEqual(lacks(thin, drawn(thin)), ['it does not open with Abstract', 'no section Limits', 'no section Conclusion', 'no references', `3 words of ${PAPER.words}`, `2 words on its page of ${PAPER.drawn}`,
    `0 equations of ${PAPER.equations}`, `0 works cited of ${PAPER.references}`, `0 labs of ${PAPER.labs}`]);
  assert.match(judge([thin], { 'docs/a': [] }, null, drawn)[0], /^docs\/a\/x.md: it does not open/);
  assert.deepEqual(judge([thin], { 'docs/a': [thin.path] }, null, drawn), []);
  assert.match(judge([whole], { 'docs/guides': [whole.path] }, null, drawn)[0], /it is a paper, so it leaves/);
  assert.deepEqual(judge([whole], { 'docs/guides': ['docs/guides/b.md'] }, null, drawn), ['docs/guides/b.md: gone, so it leaves scripts/papers-baseline.json']);
  assert.deepEqual(judge([whole, thin], { 'docs/guides': [thin.path], 'docs/a': [] }, null, drawn), ['docs/a/x.md: it does not stand in docs/guides']);
});
test('an article is judged by what its page shows: what is dropped, hidden or a formula makes no paper', () => {
  const list = '## References\n\n<!-- references:begin -->\n<!-- references:end -->\n';
  const says = '## Abstract\n\nIt opens.\n\n## Limits\n\nSome.\n\n## Conclusion\n\nSo.\n\n';
  const cited = Object.keys(known).slice(0, 5);
  const works5 = cited.map((k) => `[${citation(known[k])}](#ref-${k})`);
  const equations = ['a', 'b', 'c', 'd', 'e'].map((k) => `$$\nx\n$$\n<a id="eq-${k}"></a>\n\n`).join('');
  const marks = `${equations}${works5.join(' ')}\n\n`;
  const labs = '<!-- lab:turning -->\n<!-- lab:sector -->\n';
  const many = 'words '.repeat(PAPER.words);
  const judged = (body) => lacks({ body }, drawn({ body }));
  const none = ['0 equations of 5', '0 works cited of 5'];
  assert.deepEqual(judged(`${says}${many}\n\n${marks}${labs}${list}`), []);
  // in a block of code nothing of the page's counts, and a lab there is none
  const hidden = judged(`${says}\`\`\`\n${many}\n${marks}\`\`\`\n\n${list}`);
  assert.deepEqual([hidden.length, ...hidden.slice(1)], [4, ...none, '0 labs of 2']);
  // both lengths are asked: one that is long enough on its page alone, and one that is in its Markdown alone
  const few = (n) => `${says}${'words '.repeat(n)}\n\n${marks}${labs}${list}`;
  assert.match(judged(few(PAPER.drawn)).join(), /^\d+ words of 2500$/);
  assert.match(judged(few(PAPER.drawn - 300).replace('It opens.', () => `\`\`\`\n${'words '.repeat(700)}\n\`\`\``)).join(), /^\d+ words on its page of 2200$/);
  const words = (body) => shown(drawn({ body: says + body })).words;
  const bare = words('');
  // the list of works, a formula on its own, one in a sentence over several lines, and code in a sentence are no words of it
  assert.equal(words(`${works5.join(' ')}\n\n${list}`), words(works5.join(' ')));
  for (const no of [`$$\n${many}\n$$\n`, `$${'\\text{word}\n'.repeat(40)}x$`, `\`${many}\``]) assert.equal(words(no), bare, no.slice(0, 20));
  // what stands in the line under a table's head is never drawn, whatever it links or says
  const table = (line) => shown(drawn({ body: `${says}| A | B |\n${line}\n| one | two |\n` }));
  assert.deepEqual(table(`| ${works5[0]} | ${many} |`), table('|---|---|'));
  assert.deepEqual([table('|---|---|').words, table('|---|---|').cites], [bare + 2, 0]);
  // an equation without a formula is none, nor is a link that shows nothing
  assert.equal(shown([{ type: 'prose', html: equation('\\,', 'a', 1, 'x') }]).equations, 0);
  assert.deepEqual(linksOf('<a href="#ref-a"> <b></b></a><a class="x" href="#ref-b"><b>B</b></a>'), ['#ref-b']);
  // an entity is the sign it stands for, and a link of signs alone shows nothing to read
  assert.equal(wordsOf('<p>&amp; &amp; &quot;word&quot; &#8203; &#x200b; &nbsp; R&amp;D</p>'), 1);
  assert.deepEqual(linksOf('<a href="#a">&#8203;</a><a href="#b">&amp;</a><a href="#c">…</a><a href="#d">(1)</a>'), ['#d']);
  assert.equal(wordsOf('<p>One <code>two</code> 3 four</p><pre>five</pre>'), 2);
  // and the order of a paper's works is that of its Markdown, which the list of works is written from
  assert.deepEqual(parts('`[Work, 1949](#ref-a)` [](#ref-c) [Work, 1949](#ref-d)\n\n$$\n\n$$\n<a id="eq-a"></a>\n'), { equations: [], cites: ['d'], labs: [] });
});
test('the floor of the page is the round number under the shortest article there is, and the rule gives both', () => {
  const read = loadArticles(ROOT).filter((a) => a.body).map((a) => shown(drawn(a)).words);
  const least = Math.min(...read);
  const comma = (n) => n.toLocaleString('en-US');
  const rule = readFileSync(join(ROOT, '.ai/repo/rules/project/articles-are-papers.v1.md'), 'utf8').replace(/\s+/g, ' ');
  for (const said of [`${comma(PAPER.drawn)} words read on the page`, `${comma(PAPER.words)} words, the owner's number`, `the shortest has ${comma(least)}`, `All ${read.length} papers`]) assert.ok(rule.includes(said), `the rule does not say "${said}"`);
  assert.ok(least >= PAPER.drawn && least - PAPER.drawn < 100, `${least}`);
});
test('an article keeps its reader on this site: a link to GitHub is refused wherever it stands, a paper by its DOI is not', () => {
  const whole = guides.find((g) => g.meta.id === 'principle');
  const sent = (body) => judge([{ ...whole, body: `${whole.body}\n${body}\n` }], { 'docs/guides': [] }, null, () => drawn(whole));
  for (const body of ['[the code](https://github.com/korczis/waveglass/blob/main/src/app.js)', '<https://www.github.com/x>', 'see https://gist.github.com/x', '[raw](https://raw.githubusercontent.com/a/b/c)']) {
    const [wrong, ...more] = sent(body);
    assert.match(wrong, /^docs\/guides\/principle\.md: it sends its reader to https:\/\/[^ ]*github[^ ]*; link the page of this site/, body);
    assert.deepEqual(more, []);
  }
  assert.deepEqual(sent('[a paper](https://doi.org/10.1109/5.771073) and [pages](https://korczis.github.io/algoglyph/)'), []);
});
test('a folder newly judged brings what it lacks once; from then on its list only shrinks and never goes away', () => {
  const [one, two] = ['one', 'two'].map((id) => ({ path: `docs/a/${id}.md`, body: '', sections: [] }));
  const paper = guides.find((g) => g.meta.id === 'principle');
  const both = { 'docs/a': [one.path, two.path], 'docs/guides': [] };
  assert.deepEqual(judge([one, two, paper], both, { 'docs/guides': [] }, drawn), [], 'the trunk does not judge the folder yet');
  assert.deepEqual(judge([one, two, paper], both, both, drawn), [], 'nothing changed');
  assert.deepEqual(judge([one, two, paper], both, { ...both, 'docs/a': [one.path] }, drawn), ['docs/a/two.md: added to scripts/papers-baseline.json, which only shrinks']);
  assert.deepEqual(judge([one, two, paper], both, { ...both, 'docs/a': [] }, drawn).length, 2, 'an empty list of the trunk refuses each');
  // dropped, the folder could come back in the next change with a longer list
  assert.deepEqual(judge([paper], { 'docs/guides': [] }, both, drawn), ['docs/a: it is judged, so it stays in scripts/papers-baseline.json, if only as an empty list']);
  assert.match(judge([one], {}, null, drawn)[1], /^docs\/a: it is judged/);
  assert.deepEqual(judge([paper], both, null, drawn)[0], 'docs/a: no article stands there, so nothing judges it');
  // every kind that carries an article is judged, in this very tree
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(ROOT, BASELINE), 'utf8'))).sort(), ['docs/guides', PAPERS, ...Object.values(CARRIERS).map((c) => c.dir)].sort());
});
test('the trunk\'s list is read from the trunk: none, the plain list of old, or by folder; and without a trunk nothing is judged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-trunk-'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, stdio: 'ignore' });
  git('init', '-q', '-b', 'trunk');
  assert.throws(() => trunkBaseline(dir, 'trunk'), 'no commit to compare with');
  git('commit', '-q', '--allow-empty', '-m', 'none');
  assert.equal(trunkBaseline(dir, 'trunk'), null);
  mkdirSync(join(dir, 'scripts'));
  const commit = (x) => { writeFileSync(join(dir, BASELINE), JSON.stringify(x)); git('add', BASELINE); git('commit', '-q', '-m', 'list'); };
  commit(['docs/guides/bands.md', 'docs/stages/nco.md']);
  assert.deepEqual(trunkBaseline(dir, 'trunk'), { 'docs/guides': ['docs/guides/bands.md'], 'docs/stages': ['docs/stages/nco.md'] });
  commit([]);
  assert.deepEqual(trunkBaseline(dir, 'trunk'), { 'docs/guides': [], 'docs/stages': [] }, 'judged, with nothing left');
  commit({ 'docs/modes': ['docs/modes/am.md'] });
  assert.deepEqual(trunkBaseline(dir, 'trunk'), { 'docs/modes': ['docs/modes/am.md'] });
  rmSync(dir, { recursive: true });
});
test('an article stands under its entity\'s own name and id, and one that does not is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-carriers-'));
  const all = [{ id: 'one', name: 'First' }];
  for (const [kind, { dir: place, of, what }] of Object.entries(CARRIERS)) {
    const load = () => loadWritten(dir, kind, all);
    assert.equal(load().size, 0, 'a repository may have none');
    mkdirSync(join(dir, place), { recursive: true });
    const write = (n, text) => writeFileSync(join(dir, place, n), text);
    write('one.md', '# First\n\n## Abstract\n\nSee [the FFT](stage:fft).\n');
    const one = load().get('one');
    assert.deepEqual([one.path, one.sections, one.mentions], [`${place}/one.md`, ['Abstract'], ['stage:fft']]);
    write('one.md', '# Second\n');
    assert.throws(load, new RegExp(`one\\.md: it does not begin with "# First", the ${kind}'s own name`));
    rmSync(join(dir, place, 'one.md'));
    write('two.md', '# Two\n');
    assert.throws(load, new RegExp(`two\\.md: no ${what} has that id`));
    // the name an article stands under is the title of the entity's page
    const k = KINDS.find((x) => x.kind === kind);
    assert.deepEqual(of(ROOT), k.items(ctx().data).map((x) => ({ id: k.id(x), name: k.title(x) })));
  }
  rmSync(dir, { recursive: true });
  const papers = loadPapers(ROOT);
  const shared = papers.flatMap((p) => p.members.map((m) => m.key));
  assert.deepEqual(articles.map((a) => a.path), [...guides.map((g) => g.path), ...Object.entries(CARRIERS).flatMap(([kind, c]) => c.of(ROOT).filter((e) => !shared.includes(`${kind}:${e.id}`)).map((e) => `${c.dir}/${e.id}.md`)),
    ...papers.map((p) => p.article.path)], 'each has or owes one, its own or its family\'s');
  // the page's data carries the article, and what it links is on the page
  const window = routes(ROOT).byKey.get('stage:window');
  assert.ok(window.data.article.sections.includes('Limits') && window.relations.stage.includes('fft'));
});
test('an entity of each kind shows its article: the facts first with its contents, then the article, then the rest', () => {
  const article = (title) => ({ path: 'x.md', body: `## ${title}\n\nSee [the FFT](stage:fft), [narrow FM](mode:nfm) and [the bands](guide:bands).\n`, sections: [title], images: [], mentions: ['stage:fft', 'mode:nfm', 'guide:bands'] });
  const page = (kind, id, a) => {
    const data = load(ROOT);
    const items = { mode: data.modes, protocol: data.protocols, stage: data.stages }[kind];
    const x = items.find((y) => y.id === id);
    if (a) x.article = a; else delete x.article;
    const r = routes(ROOT, data);
    const langs = [{ lang: 'en', t: (s) => s }];
    return { entity: r.byKey.get(`${kind}:${id}`), specs: siteModels({ ...ctx(), data, r, link, href, ext: 'svg', langs }).find((p) => p.path === `${kind}s/${id}/`).model.specs };
  };
  for (const [kind, id] of [['mode', 'am'], ['protocol', 'ev1527'], ['protocol', 'mode-s'], ['stage', 'nco']]) {
    const [bare, told] = [page(kind, id), page(kind, id, article('Its own part'))];
    const ids = (p) => p.specs.map((s) => s.id);
    assert.equal(ids(told)[1], 'its-own-part', `${kind}:${id}`);
    assert.deepEqual(ids(told).filter((x) => x !== 'its-own-part').slice(0, ids(bare).length - 1), ids(bare).slice(0, -1), 'what was there still is');
    assert.ok(told.specs.every((s) => s.wide), 'one column');
    assert.match(JSON.stringify(told.specs[0]), /In it.*#its-own-part/);
    assert.equal(told.entity.relations.guide?.includes('bands') || false, bare.entity.relations.guide?.includes('bands') || false, 'a guide says so itself');
    if (kind === 'protocol') assert.deepEqual([told.entity.relations.stage, told.entity.relations.mode, told.entity.relations.band], [['fft'], ['nfm'], bare.entity.relations.band]);
    if (kind === 'mode') assert.deepEqual([told.entity.relations.stage, told.entity.relations.mode], [bare.entity.relations.stage, ['nfm']], 'its stages are those it runs');
  }
  assert.throws(() => page('mode', 'am', article('Mode stages')), /x\.md: two parts of the page have the id mode-stages; name the section otherwise/);
});
test('every work of the list is cited by an article, whole, and named as its entry says', () => {
  const cited = new Set(articles.flatMap((g) => parts(g.body).cites));
  assert.deepEqual(Object.keys(known).filter((k) => !cited.has(k)), []);
  for (const [k, w] of Object.entries(known)) for (const f of ['authors', 'title', 'in', ...(w.number ? ['number'] : ['volume', 'issue', 'pages']), 'year', 'doi']) assert.ok(w[f] && w[f].length !== 0, `${k}: ${f}`);
  assert.equal(citation({ authors: ['C. E. Shannon'], year: 1949 }), 'Shannon, 1949');
  assert.equal(citation({ authors: ['J. W. Cooley', 'J. W. Tukey'], year: 1965 }), 'Cooley and Tukey, 1965');
  assert.equal(citation({ authors: ['A. One', 'B. Two', 'C. Three'], year: 2000 }), 'One et al., 2000');
  assert.match(referencesSpec(['shannon1949'], known, 'c').html, /<li id="ref-shannon1949">C\. E\. Shannon: <a class="c" href="https:\/\/doi\.org\/10\.1109\/JRPROC\.1949\.232969">/);
  assert.deepEqual(citations(['cooley1965'], known)[0].author.map((a) => a.name), known.cooley1965.authors);
});
test('the Markdown lists the works it cites, each with the anchor its citation leads to', () => {
  for (const g of guides) assert.equal(withReferences(g.body, known), g.body, `${g.path}: node scripts/figures.mjs`);
  const text = 'See [Shannon, 1949](#ref-shannon1949).\n\n<!-- references:begin -->\nold\n<!-- references:end -->\n';
  assert.match(withReferences(text, known), /begin -->\n1\. <a id="ref-shannon1949"><\/a>C\. E\. Shannon: \[Communication in the Presence of Noise\]\(https:.*1949\.\n<!-- references:end/);
});
test('a stale list of works is told of, or written anew, and a fresh one is left alone', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-papers-'));
  mkdirSync(join(dir, 'docs/guides'), { recursive: true });
  cpSync(join(ROOT, 'docs/guides/references.json'), join(dir, 'docs/guides/references.json'));
  const old = '[Shannon, 1949](#ref-shannon1949)\n\n<!-- references:begin -->\n<!-- references:end -->\n';
  writeFileSync(join(dir, 'a.md'), old);
  assert.equal(writeReferences(dir, ['a.md'], true), 1);
  assert.equal(readFileSync(join(dir, 'a.md'), 'utf8'), old, 'a check writes nothing');
  assert.equal(writeReferences(dir, ['a.md'], false), 0);
  assert.match(readFileSync(join(dir, 'a.md'), 'utf8'), /1\. <a id="ref-shannon1949">/);
  assert.equal(writeReferences(dir, ['a.md'], true), 0);
  rmSync(dir, { recursive: true });
});
test('a link inside an article is held to what it names', () => {
  const own = { equations: ['iq', 'alias'], labs: ['sampling'] };
  const to = (target, label) => within(target, label, own, known, 'x.md');
  assert.equal(to('#eq-alias', '(2)'), '#eq-alias');
  assert.equal(to('#ref-shannon1949', 'Shannon, 1949'), '#ref-shannon1949');
  assert.equal(to('#lab-sampling', 'the lab'), '#lab-sampling-frame');
  assert.throws(() => to('#eq-alias', '(1)'), /x.md: the equation alias is \(2\), not \(1\)/);
  assert.throws(() => to('#eq-none', '(1)'), /the equation none, which it does not have/);
  assert.throws(() => to('#ref-shannon1949', 'Shannon, 1948'), /is cited as Shannon, 1949, not/);
  assert.throws(() => to('#ref-nobody1900', 'x'), /cites nobody1900, which is no work/);
  assert.throws(() => to('#lab-none', 'x'), /#lab-none, which is no equation, work or lab/);
  assert.throws(() => to('#top', 'x'), /#top, which is no equation, work or lab/);
});
test('mathematics is MathML, broken where the text allows it, and what cannot be read is refused', () => {
  assert.match(math('x[n]', 'x.md'), /^<math>.*<mi>x<\/mi>/);
  assert.throws(() => math('\\frac{1', 'x.md'), /x.md: cannot read the mathematics/);
  const two = equation('a = b, \\qquad c = d', 'ab', 1, 'x.md', 'c');
  assert.equal(two.match(/<math/g).length, 2);
  assert.match(two, /aria-label="Equation 1" id="eq-ab"/);
  assert.match(equation('a', undefined, undefined, 'x.md', 'c'), /aria-label="An equation"><div/);
  for (const g of guides) assert.doesNotMatch(JSON.stringify(guideSpecs({ path: 'guides/x/', data: g }, ctx())), /tml-err|\$\$|<!-- (?:lab|ref)|&lt;a id/, g.path);
});
let context = null;
/** What a guide is rendered with, read once. */
function ctx() {
  const data = context ? null : load(ROOT);
  context = context || { root: ROOT, data, r: routes(ROOT, data), repo: 'https://example.test/r', revision: 'a'.repeat(40) };
  return context;
}
test('an article places its parts where it says, and a broken one fails the build', () => {
  const place = { id: 'x', order: 1, audience: ['learn'], figure: 'fm' };
  const specs = (body) => guideSpecs({ path: 'guides/x/', data: parseGuide(`---\ntitle: T\ndescription: D\n---\n${body}`, 'x.md', place) }, ctx());
  const whole = specs('## One\n\n$$\na\n$$\n<a id="eq-a"></a>\n\nSee [(1)](#eq-a) and [Shannon, 1949](#ref-shannon1949), $x$.\n\n$$\nb\n$$\n\n<!-- lab:sampling -->\n\n<!-- spec:figure -->\n\n## References\n\n<!-- references:begin -->\nold\n<!-- references:end -->\n');
  assert.deepEqual(whole.map((s) => s.id), ['one', 'lab-sampling', 'fm', 'references']);
  assert.match(whole[0].html, /id="eq-a".*href="#eq-a">\(1\)<\/a> and <a [^>]*href="#ref-shannon1949">Shannon, 1949<\/a>, <math>.*An equation/);
  assert.throws(() => specs('## One\n\n$$\na\n'), /x.md: an equation that never ends/);
  assert.throws(() => specs('## One\n\n$$ a = b $$\n'), /x.md: a line that opens a block and is none, such as \$\$ with its equation beside it: \$\$ a = b \$\$/);
  assert.throws(() => specs('## One\n\n<!-- lab:none -->\n'), /x.md: no lab none/);
});
