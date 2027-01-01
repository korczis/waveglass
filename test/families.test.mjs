// The papers of families (scripts/families.mjs) and the check against copies (scripts/copies.mjs), rule
// project.articles-are-papers: who is treated where, what is refused, and how close two articles may come.
// Run: node --test test/families.test.mjs
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LIMITS, RUN, common, copies, main, measured, own } from '../scripts/copies.mjs';
import { PAPERS, SECTION, loadPapers, parsePaper, unheld } from '../scripts/families.mjs';
import { articleSpecs } from '../scripts/guide-render.mjs';
import { loadArticles } from '../scripts/guides.mjs';
import { lacks } from '../scripts/papers.mjs';
import { siteModels } from '../scripts/pages.mjs';
import { KINDS, href, link, load, routes } from '../scripts/routes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NAMES = new Map([['mode:one', 'ONE'], ['mode:two', 'TWO'], ['protocol:three', 'Three']]);
// words no two of which follow each other twice
const words = (n, from = 0) => Array.from({ length: n }, (_, i) => [...String(from + i)].map((d) => 'abcdefghij'[d]).join('').padStart(4, 'x')).join(' ');
const paper = (members, sections, title = 'A family') => `---\ntitle: ${title}\ndescription: What it is.\nmembers: ${members}\n---\n## Abstract\n\nIt opens.\n\n${sections}`;
const section = (heading, key, n = SECTION, from = 0) => `## ${heading}\n\n[it](${key}) ${words(n, from)}\n\n`;
const parse = (text) => parsePaper(text, `${PAPERS}/x.md`, NAMES);
const data = load(ROOT);
const r = routes(ROOT, data);
const ctx = { root: ROOT, data, r, repo: 'https://example.test/r', revision: 'a'.repeat(40), link, href, ext: 'svg', langs: [{ lang: 'en', t: (s) => s }] };

test('a family paper names its members, and each has a section of its own that leads to its page', () => {
  const p = parse(paper('mode:one, protocol:three', section('ONE: the first', 'mode:one') + section('Three', 'protocol:three')));
  assert.deepEqual([p.id, p.title, p.summary, p.article.path], ['x', 'A family', 'What it is.', 'docs/papers/x.md']);
  assert.deepEqual(p.members, [{ key: 'mode:one', name: 'ONE', section: 'ONE: the first' }, { key: 'protocol:three', name: 'Three', section: 'Three' }]);
  assert.deepEqual(p.article.mentions, ['mode:one', 'protocol:three']);
});
test('a member nobody knows, without a section, named twice, thin or not linked is refused, and so is a family of one', () => {
  const both = section('ONE', 'mode:one') + section('TWO', 'mode:two');
  const refused = (members, sections, why) => assert.throws(() => parse(paper(members, sections)), why);
  refused('mode:one, mode:four', both, /x\.md: the member mode:four is no mode or protocol/);
  refused('mode:one, stage:fft', both, /the member stage:fft is no mode or protocol/);
  refused('mode:one, mode:two', section('ONE', 'mode:one') + section('TWOFOLD', 'mode:two'), /its member mode:two has no section of its own: a heading "TWO", or "TWO: …"/);
  refused('mode:one, mode:one', both, /it names a member twice/);
  refused('mode:one', both, /two members or more/);
  refused('', both, /it has no members/);
  // a heading is read as the page reads it
  assert.deepEqual(parse(paper('mode:one, mode:two', both.replace('## ONE', '##  ONE '))).members[0].section, 'ONE');
  refused('mode:one, mode:two', `${section('ONE', 'mode:one')}\`\`\`\n${section('TWO', 'mode:two')}\`\`\`\n`, /its member mode:two has no section of its own/);
  assert.throws(() => parse(paper('mode:one, mode:two', both, 'T\nodd: 1')), /front matter names odd/);
  assert.throws(() => parse('# no front matter'), /no front matter/);
});
test('a member\'s section is judged as its page draws it: it links the member where a reader sees it, and has words enough', () => {
  const judged = (two) => {
    const p = parsePaper(paper('mode:bpsk, mode:qpsk', section('BPSK', 'mode:bpsk') + two), `${PAPERS}/x.md`, new Map([['mode:bpsk', 'BPSK'], ['mode:qpsk', 'QPSK']]));
    return unheld(p.members, articleSpecs({ path: 'papers/x/' }, p.article, ctx), (key) => `../../${r.byKey.get(key).path}`);
  };
  const two = section('QPSK', 'mode:qpsk');
  assert.deepEqual(judged(two), []);
  assert.deepEqual(judged(section('QPSK', 'mode:bpsk')), ['the section "QPSK" does not link mode:qpsk']);
  assert.deepEqual(judged(section('QPSK', 'mode:qpsk', 20)), [`the section "QPSK" has 21 words of ${SECTION}`]);
  // a link cut in half, a block of code, and the line under the head of a table, which no page draws
  for (const no of ['](mode:qpsk)', '```\n[it](mode:qpsk)\n```\n', '| A |\n| [it](mode:qpsk) |\n| one |\n\n']) {
    assert.deepEqual(judged(two.replace('[it](mode:qpsk)', no)), ['the section "QPSK" does not link mode:qpsk'], no);
  }
  const formula = `$${'\\text{word}\n'.repeat(SECTION)}x$`;
  assert.deepEqual(judged(`## QPSK\n\n[it](mode:qpsk) ${formula}\n\n`), [`the section "QPSK" has 1 words of ${SECTION}`]);
});
test('an entity is treated once: not in two families, nor in a family beside a paper of its own', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-families-'));
  const put = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
  try {
    for (const f of ['server/profiles.json', 'server/protocols.json', 'server/dsp-chain.json']) put(f, readFileSync(join(ROOT, f), 'utf8'));
    assert.deepEqual(loadPapers(dir), [], 'a repository may have none');
    const text = (a, b) => paper(`mode:${a}, mode:${b}`, section(a.toUpperCase(), `mode:${a}`) + section(b.toUpperCase(), `mode:${b}`, SECTION, 400));
    put('docs/papers/a.md', text('bpsk', 'qpsk'));
    assert.deepEqual(loadPapers(dir).map((p) => p.members.length), [2]);
    put('docs/papers/b.md', text('dbpsk', 'qpsk'));
    assert.throws(() => loadPapers(dir), /docs\/papers\/b\.md: its member mode:qpsk is already treated in docs\/papers\/a\.md/);
    rmSync(join(dir, 'docs/papers/b.md'));
    put('docs/modes/bpsk.md', '# BPSK\n\n## Abstract\n\nIts own.\n');
    assert.throws(() => loadPapers(dir), /docs\/papers\/a\.md: its member mode:bpsk is already treated in docs\/modes\/bpsk\.md/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('each paper of the site is a paper, stands in place of its members\' own, and leads to them and back', () => {
  const papers = loadPapers(ROOT);
  const articles = loadArticles(ROOT);
  const pages = new Map(siteModels(ctx).map((p) => [p.path, p.model]));
  assert.ok(papers.length >= 1 && KINDS.some((k) => k.kind === 'paper'));
  for (const p of papers) {
    assert.deepEqual(lacks(p.article, articleSpecs({ path: `papers/${p.id}/` }, p.article, ctx)), [], p.id);
    assert.ok(articles.includes(articles.find((a) => a.path === p.article.path)));
    const own = pages.get(`papers/${p.id}/`);
    const anchors = own.specs.map((s) => s.id);
    for (const { key, section: name } of p.members) {
      const [kind, id] = key.split(':');
      assert.ok(!articles.some((a) => a.path === `docs/${kind}s/${id}.md`), `${key} owes no paper of its own`);
      const e = r.byKey.get(key);
      assert.deepEqual(e.relations.paper, [p.id]);
      const facts = pages.get(e.path).specs[0].items;
      const hash = /href="\.\.\/\.\.\/papers\/([a-z0-9-]+)\/#([a-z0-9-]+)"/.exec(facts.find(([label]) => label === 'Its section there')[1]);
      assert.ok(hash[1] === p.id && anchors.includes(hash[2]), `${key}: ${hash[2]}`);
      assert.match(JSON.stringify(own.specs[0]), new RegExp(`${e.path}.*#${hash[2]}`), name);
    }
  }
  // a paper that hides the link of a member stops the build
  const hidden = { ...data, papers: data.papers.map((p) => ({ ...p, article: { ...p.article, body: p.article.body.replace(/\[([^\]]+)\]\(mode:bpsk\)/g, '$1') } })) };
  assert.throws(() => siteModels({ ...ctx, data: hidden, r: routes(ROOT, hidden) }), /docs\/papers\/coherent-psk\.md: the section "BPSK[^"]*" does not link mode:bpsk/);
  assert.ok(!pages.get('modes/qam-16/').specs[0].items.some(([label]) => label === 'Its section there'), 'one of no family says nothing of it');
});
test('what articles share by right is left out before they are compared', () => {
  const body = '## A heading\n\nThe [narrow FM](mode:nfm) of 12.5 kHz, see [Shannon, 1949](#ref-shannon1949) and `code here`, $x^2$.\n\n$$\na = b\n$$\n<a id="eq-a"></a>\n\n```sh\nrun it\n```\n\n<!-- lab:one -->\n\n<!-- references:begin -->\n1. A work\n<!-- references:end -->\n';
  assert.deepEqual(own(body), ['the', '@', 'of', '#', 'khz', 'see', 'shannon', '#', 'and']);
  assert.deepEqual(own(''), []);
});
test('a copy is refused, by its share and by its longest passage, and another device\'s numbers do not hide it', () => {
  const article = (path, text) => ({ path, body: `## One\n\n${text}\n` });
  const judge = (...texts) => copies(measured(texts.map((t, i) => article(`docs/x/${i}.md`, t))));
  assert.deepEqual(judge(words(400), words(400, 1000)), []);
  const [whole, ...more] = judge(words(400), words(400));
  assert.match(whole, /docs\/x\/0\.md and docs\/x\/1\.md: 100\.0 % of the shorter stands word for word in the other, more than 5\.0 %/);
  assert.match(more[0], /0\.md#One and docs\/x\/1\.md#One: 100\.0 % of the shorter section/);
  assert.match(more[1], /a passage of 400 words is the same: "xxxa xxxb/);
  // one common passage under each limit, and one over that of its length
  assert.deepEqual(judge(`${words(LIMITS.passage - 1)} ${words(2000, 1000)}`, `${words(LIMITS.passage - 1)} ${words(2000, 4000)}`), []);
  assert.match(judge(`${words(LIMITS.passage)} ${words(2000, 1000)}`, `${words(LIMITS.passage)} ${words(2000, 4000)}`).join(), /^docs[^,]*a passage of 60 words/);
  // two sections of one article are held to it too, however short
  const twice = (n) => copies(measured([{ path: 'docs/x/0.md', body: `## One\n\n${words(n)}\n\n## Two\n\n${words(n)}\n` }]));
  assert.deepEqual(twice(LIMITS.passage - 1), []);
  assert.match(twice(LIMITS.passage).join(), /^docs\/x\/0\.md#One and docs\/x\/0\.md#Two: a passage of 60 words/);
  const device = (hz) => `The pulse lasts ${hz} µs and the gap after it lasts ${2 * hz} µs. ${words(LIMITS.passage)}`;
  assert.match(judge(device(300), device(471)).at(-1), /a passage of 73 words/);
  // a text shorter than one sequence has nothing to compare
  assert.deepEqual(common({ path: 'a', words: [], at: new Map() }, { path: 'b', words: [], at: new Map() }), { a: 'a', b: 'b', share: 0, passage: [] });
  assert.equal(RUN, 8);
});
test('no two articles of the site are copies, and the limits stand clear of what was measured', () => {
  const m = measured(loadArticles(ROOT));
  assert.deepEqual(copies(m), []);
  // the rule gives the measured highest: an article that comes nearer changes it there, with a look at the pair
  const rule = readFileSync(join(ROOT, '.ai/repo/rules/project/articles-are-papers.v1.md'), 'utf8');
  for (const said of [`${(100 * m.papers[0].share).toFixed(1)} %`, `${(100 * m.sections[0].share).toFixed(1)} %`, `${m.passages[0].passage.length} words`]) assert.ok(rule.includes(said), `the rule does not give ${said} as the highest measured`);
  for (const limit of [`${100 * LIMITS.paper} %`, `${100 * LIMITS.section} %`, `${LIMITS.passage} words`, `${SECTION} words`]) assert.ok(rule.includes(limit), limit);
  const said = [];
  assert.equal(main(loadArticles(ROOT), (s) => said.push(s)), 0);
  assert.match(said[0], /^copies: \d+ pairs of articles, \d+ of sections$/);
  const twin = loadArticles(ROOT).find((a) => a.body);
  assert.equal(main([twin, { ...twin, path: 'docs/x/twin.md' }], () => {}), 1);
});
test('the check runs as the command its rule names, and its exit code is the answer', () => {
  const said = spawnSync(process.execPath, [new URL('../scripts/copies.mjs', import.meta.url).pathname], { encoding: 'utf8' });
  assert.equal(said.status, 0, said.stdout + said.stderr);
  assert.match(said.stdout, /^copies: \d+ pairs of articles/);
});
