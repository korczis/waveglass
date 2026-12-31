// The parts of test/entities.cjs (test/entity-parts.cjs) together are the whole: every route, lab and step
// is one part's, on the site as it is built, the parts are about even, and CI runs each of them, before
// the deploy and on production. Run: node --test test/entity-parts.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { jobs } from '../scripts/readings.mjs';

const { labWork, parsePart, share, takes, within } = createRequire(import.meta.url)('./entity-parts.cjs');
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const json = (f) => JSON.parse(read(`dist/api/${f}.json`));
const partsOf = (n) => Array.from({ length: n }, (_, i) => ({ part: i + 1, parts: n }));

// what the suite walks, read from the files it reads over HTTP
const routes = [...read('dist/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const articles = ['guides', 'papers', 'stages', 'modes', 'protocols'].flatMap((plural) => json(plural).items
  .map(({ id }) => ({ route: `${plural}/${id}/`, ...json(`${plural}/${id}`).data })).filter((a) => a.markdown));
const withLabs = articles.filter((a) => a.labs.length);
const labsOf = (list) => list.flatMap((a) => a.labs.map((lab) => `${a.route}#${lab.id}`));

/** Each item is in one part and in one alone, and each part keeps the list's order. */
function whole(items, n, weight) {
  const parts = partsOf(n).map((p) => share(items, p, weight));
  assert.deepEqual(parts.flat().sort(), [...items].sort(), `${n} parts are the whole, each item once`);
  for (const own of parts) assert.deepEqual(own, items.filter((x) => own.includes(x)), 'in the list\'s order');
  return parts;
}

test('the parts together walk every route and every lab once, whatever their number', () => {
  assert.ok(routes.length > 100 && withLabs.length > 2, `${routes.length} routes, ${withLabs.length} articles with labs`);
  for (const n of [1, 2, 3, 5]) {
    whole(routes, n);
    whole(articles.map((a) => a.route), n);
    const labs = partsOf(n).map((p) => labsOf(share(withLabs, p, labWork)));
    assert.deepEqual(labs.flat().sort(), labsOf(withLabs).sort());
  }
  assert.deepEqual(share(routes, parsePart('1/1')), routes, 'one part is the suite as it was');
  assert.deepEqual(whole([], 2), [[], []]);
});
test('the parts have about as much to do: no two differ by more than one item', () => {
  for (const [items, weight] of [[routes, () => 1], [withLabs, labWork]]) {
    const load = partsOf(2).map((p) => share(items, p, weight).reduce((n, x) => n + weight(x), 0));
    assert.ok(Math.abs(load[0] - load[1]) <= Math.max(...items.map(weight)), load.join(' and '));
    console.log(`${items.length} items, work ${load.join(' and ')}`);
  }
  assert.deepEqual(partsOf(2).map((p) => share([1, 2, 3, 9], p, (x) => x)), [[9], [1, 2, 3]], 'the heaviest is placed first');
});
test('a step without a list is one part\'s, and one that walks a list takes its share of it', () => {
  for (const n of [1, 2, 3]) for (let k = 0; k < 30; k++) assert.equal(partsOf(n).filter((p) => takes(k, p)).length, 1);
  const steps = read('test/entities.cjs').split(/^ {2}await step\(/m).slice(1).map((text) => text.split(/^ {2}\}\);$/m)[0]);
  const shared = steps.filter((text) => /', async \(mine\) => \{$/m.test(text));
  assert.equal(steps.filter((text) => /', async \(\) => \{$/m.test(text)).length + shared.length, steps.length, 'a step is of one kind or the other');
  // the last alone runs in every part whole: each judges the errors of the pages it opened itself
  assert.deepEqual(shared.filter((text) => !/\bmine\(/.test(text)).map((text) => text.slice(1, text.indexOf('\'', 1))), ['no console errors']);
  assert.ok(shared.length > 2 && steps.length > shared.length);
  // the lists that grow with the site are walked by share alone: every route, every article
  for (const text of steps.filter((t) => /await articles\(\)|czech\(routes\)/.test(t))) assert.ok(shared.includes(text), text.slice(0, 60));
});
test('CI runs every part once before the deploy, and once on production after it', () => {
  const runs = [...jobs(read('.github/workflows/ci.yml'))].flatMap(([job, text]) => [...text.matchAll(/^ +run: .*node test\/entities\.cjs(.*)$/gm)]
    .map(([, options]) => ({ job, after: /^ {4}needs: deploy$/m.test(text), ...parsePart((/ --part (\S+)/.exec(options) || [, '1/1'])[1]) })));
  for (const after of [false, true]) {
    const own = runs.filter((r) => r.after === after);
    assert.ok(own.length > 1);
    assert.deepEqual(own.map(({ part, parts }) => ({ part, parts })), partsOf(own.length), after ? 'on production' : 'before the deploy');
    assert.equal(new Set(own.map((r) => r.job)).size, own.length, 'side by side: a job for each');
  }
});
test('a part that is none is refused, so no job runs an empty suite', () => {
  assert.deepEqual(parsePart('2/3'), { part: 2, parts: 3 });
  for (const text of ['0/2', '3/2', '1', '1/0', '', 'a/b', '1/2/3', undefined]) assert.throws(() => parsePart(text), /--part is <k>\/<n>/, String(text));
});
test('a step that hangs is given up by its limit and says so; one that fails or ends keeps its own word', async () => {
  assert.equal(await within(Promise.resolve(7), 1000), 7);
  await assert.rejects(within(Promise.reject(new Error('its own')), 1000), (e) => e.message === 'its own' && !e.hangs);
  await assert.rejects(within(new Promise(() => {}), 20), (e) => e.hangs === true && e.message === 'not done within 0.02 s');
});
