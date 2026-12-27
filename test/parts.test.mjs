// The parts the page loads beside itself: the production check in ci.yml fetches those its pattern finds in the
// published page, so a part of another kind would be missed in silence. Run: node --test test/parts.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
/** The pattern the workflow gives to grep, whichever it is now. */
const pattern = (yml) => {
  const found = [...yml.matchAll(/parts=\$\(grep -oE '([^']+)' dist\/app\/index\.html/g)];
  assert.equal(found.length, 1, 'ci.yml looks for the parts of the page in one place');
  return found[0][1];
};
/** What `partOf` is asked for in `source`; its own definition and its second try hand on `file`. */
const parts = (source) => [...source.matchAll(/\bpartOf\(\s*([^,)]*)/g)].map((m) => m[1].trim()).filter((a) => a !== 'file');
/** Those the pattern does not find by their whole name, and those that are no plain name. */
const missed = (source, found) => parts(source).filter((a) => !/^(['"`])[^'"`$]+\1$/.test(a) || !new RegExp(`^(?:${found})$`).test(a.slice(1, -1)));

const FOUND = pattern(read('.github/workflows/ci.yml'));

test('the production check finds every part the page loads', () => {
  const files = readdirSync(new URL('../src', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js'));
  const all = files.map((f) => read(`src/${f}`)).join('\n');
  assert.ok(parts(all).length > 0, 'the page loads parts');
  assert.deepEqual(missed(all, FOUND), []);
});

test('a part of another kind, one found by half its name and one named elsewhere are refused', () => {
  assert.deepEqual(missed("partOf('rhai.wasm')", FOUND), []);
  assert.deepEqual(missed("partOf('bands.json'); partOf('Rhai_two.wasm'); partOf(name)", FOUND), ["'bands.json'", "'Rhai_two.wasm'", 'name']);
  assert.throws(() => pattern('parts=none'), /in one place/);
});
