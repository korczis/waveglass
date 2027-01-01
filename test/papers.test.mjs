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
import { guideSpecs } from '../scripts/guide-render.mjs';
import { CARRIERS, loadArticles, loadGuides, loadWritten, parseGuide } from '../scripts/guides.mjs';
import { siteModels } from '../scripts/pages.mjs';
import { PAPERS, loadPapers } from '../scripts/families.mjs';
import { BASELINE, PAPER, citation, citations, equation, judge, lacks, math, parts, referencesSpec, trunkBaseline, withReferences, within, works, writeReferences } from '../scripts/papers.mjs';
import { KINDS, href, link, load, routes } from '../scripts/routes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const known = works(ROOT);
const guides = loadGuides(ROOT);
const articles = loadArticles(ROOT);

test('every article is a paper or stands in the list of those to be written, which only shrinks', () => {
  assert.deepEqual(judge(articles, JSON.parse(readFileSync(join(ROOT, BASELINE), 'utf8')), trunkBaseline(ROOT)), []);
});
test('what is not a paper is told what it lacks, and the list cannot hide one', () => {
  const thin = { path: 'docs/a/x.md', body: 'Two words.', sections: ['One'] };
  const whole = guides.find((g) => g.meta.id === 'principle');
  assert.deepEqual(lacks(whole), []);
  assert.deepEqual(lacks(thin), ['it does not open with Abstract', 'no section Limits', 'no section Conclusion', 'no references', `2 words of ${PAPER.words}`, `2 words of prose of ${PAPER.prose}`,
    `0 equations of ${PAPER.equations}`, `0 works cited of ${PAPER.references}`, `0 labs of ${PAPER.labs}`]);
  assert.match(judge([thin], { 'docs/a': [] }, null)[0], /^docs\/a\/x.md: it does not open/);
  assert.deepEqual(judge([thin], { 'docs/a': [thin.path] }, null), []);
  assert.match(judge([whole], { 'docs/guides': [whole.path] }, null)[0], /it is a paper, so it leaves/);
  assert.deepEqual(judge([whole], { 'docs/guides': ['docs/guides/b.md'] }, null), ['docs/guides/b.md: gone, so it leaves scripts/papers-baseline.json']);
  assert.deepEqual(judge([whole, thin], { 'docs/guides': [thin.path], 'docs/a': [] }, null), ['docs/a/x.md: it does not stand in docs/guides']);
});
test('what stands in code or in a comment makes no paper, and neither does a formula without prose', () => {
  const list = '<!-- references:begin -->\n<!-- references:end -->\n';
  const says = '## Abstract\n\nIt opens.\n\n## Limits\n\nSome.\n\n## Conclusion\n\nSo.\n\n';
  const marks = ['a', 'b', 'c', 'd', 'e'].map((k) => `$$\nx\n$$\n<a id="eq-${k}"></a>\n\n[Work, 1949](#ref-${k})\n\n`).join('');
  const labs = '<!-- lab:one -->\n<!-- lab:two -->\n';
  const many = 'words '.repeat(PAPER.words);
  assert.deepEqual(lacks({ body: `${says}${many}\n\n${marks}${labs}${list}` }), []);
  const none = ['0 equations of 5', '0 works cited of 5', '0 labs of 2'];
  const hidden = lacks({ body: `${says}\`\`\`\n${many}\n${marks}${labs}\`\`\`\n\n${list}` });
  assert.deepEqual([hidden.length, ...hidden.slice(2)], [5, ...none]);
  assert.match(hidden[0], /^\d words of 2500$/);
  assert.match(lacks({ body: `${says}${marks}${labs}${list}<!-- ${many} -->` })[0], /^\d+ words of 2500$/);
  // the formulas count as words of the article, and not as its prose
  assert.match(lacks({ body: `${says}${marks}$$\n${many}\n$$\n\n${labs}${list}` }).join(), /^\d+ words of prose of 2400$/);
  // a heading, a work in code, a picture and an equation without a formula are not what they look like
  assert.match(lacks({ body: `\`\`\`\n## Abstract\n\`\`\`\n${says.replace('## Abstract', '## Other')}` })[0], /does not open with Abstract/);
  assert.deepEqual(parts('`[Work, 1949](#ref-a)` ![a](#ref-b) [](#ref-c) [Work, 1949](#ref-d)\n\n$$\n\n$$\n<a id="eq-a"></a>\n').cites, ['d']);
  assert.deepEqual(parts('$$\n\n$$\n<a id="eq-a"></a>\n\n<a id="eq-b"></a>\n').equations, []);
});
test('a folder newly judged brings what it lacks once; from then on its list only shrinks and never goes away', () => {
  const [one, two] = ['one', 'two'].map((id) => ({ path: `docs/a/${id}.md`, body: '', sections: [] }));
  const paper = guides.find((g) => g.meta.id === 'principle');
  const both = { 'docs/a': [one.path, two.path], 'docs/guides': [] };
  assert.deepEqual(judge([one, two, paper], both, { 'docs/guides': [] }), [], 'the trunk does not judge the folder yet');
  assert.deepEqual(judge([one, two, paper], both, both), [], 'nothing changed');
  assert.deepEqual(judge([one, two, paper], both, { ...both, 'docs/a': [one.path] }), ['docs/a/two.md: added to scripts/papers-baseline.json, which only shrinks']);
  assert.deepEqual(judge([one, two, paper], both, { ...both, 'docs/a': [] }).length, 2, 'an empty list of the trunk refuses each');
  // dropped, the folder could come back in the next change with a longer list
  assert.deepEqual(judge([paper], { 'docs/guides': [] }, both), ['docs/a: it is judged, so it stays in scripts/papers-baseline.json, if only as an empty list']);
  assert.match(judge([one], {}, null)[1], /^docs\/a: it is judged/);
  assert.deepEqual(judge([paper], both, null)[0], 'docs/a: no article stands there, so nothing judges it');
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
