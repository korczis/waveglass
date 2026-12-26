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
import { loadArticles, loadGuides, loadStages, parseGuide } from '../scripts/guides.mjs';
import { PAPER, citation, citations, equation, judge, lacks, math, parts, referencesSpec, withReferences, within, works, writeReferences } from '../scripts/papers.mjs';
import { load, routes } from '../scripts/routes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const known = works(ROOT);
const guides = loadGuides(ROOT);
const articles = loadArticles(ROOT);

test('every article is a paper or stands in the list of those to be written, which only shrinks', () => {
  let was = null;
  try { was = JSON.parse(execFileSync('git', ['show', 'origin/main:scripts/papers-baseline.json'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { /* the trunk has none yet */ }
  assert.deepEqual(judge(articles, JSON.parse(readFileSync(join(ROOT, 'scripts/papers-baseline.json'), 'utf8')), was), []);
});
test('what is not a paper is told what it lacks, and the list cannot hide one', () => {
  const thin = { path: 'a.md', body: 'Two words.', sections: ['One'] };
  const whole = guides.find((g) => g.meta.id === 'principle');
  assert.deepEqual(lacks(whole), []);
  assert.deepEqual(lacks(thin), ['it does not open with Abstract', 'no section Limits', 'no section Conclusion', 'no references', `2 words of ${PAPER.words}`,
    `0 equations of ${PAPER.equations}`, `0 works cited of ${PAPER.references}`, `0 labs of ${PAPER.labs}`]);
  assert.match(judge([thin], [], null)[0], /^a.md: it does not open/);
  assert.deepEqual(judge([thin], ['a.md'], null), []);
  assert.deepEqual(judge([thin], ['a.md'], []), ['a.md: added to scripts/papers-baseline.json, which only shrinks']);
  assert.match(judge([whole], [whole.path], null)[0], /it is a paper, so it leaves/);
  assert.match(judge([], ['b.md'], null)[0], /b.md: gone/);
});
test('a stage\'s article stands under the stage\'s own name and id, and one that does not is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-stages-'));
  const stages = [{ id: 'one', name: 'First' }];
  assert.equal(loadStages(dir, stages).size, 0, 'a repository may have none');
  mkdirSync(join(dir, 'docs/stages'), { recursive: true });
  const write = (n, text) => writeFileSync(join(dir, 'docs/stages', n), text);
  write('one.md', '# First\n\n## Abstract\n\nSee [the FFT](stage:fft).\n');
  const one = loadStages(dir, stages).get('one');
  assert.deepEqual([one.path, one.sections, one.mentions], ['docs/stages/one.md', ['Abstract'], ['stage:fft']]);
  write('one.md', '# Second\n');
  assert.throws(() => loadStages(dir, stages), /one\.md: it begins with "# First"/);
  rmSync(join(dir, 'docs/stages/one.md'));
  write('two.md', '# Two\n');
  assert.throws(() => loadStages(dir, stages), /two\.md: no DSP stage/);
  rmSync(dir, { recursive: true });
  // the page's data carries the article, and what it links is on the page
  const window = routes(ROOT).byKey.get('stage:window');
  assert.ok(window.data.article.sections.includes('Limits') && window.relations.stage.includes('fft'));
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
let context;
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
