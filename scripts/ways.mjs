// The ways to work the radio's page without the mouse: what its address takes (server/address.json) and what its keys
// do (the table of src/app.js), as rows for the page of the API (scripts/pages.mjs) and docs/reference.md
// (scripts/markdown.mjs). test/told.test.mjs holds the address to the parts the page's code reads.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beside } from './listed.mjs';

/** Every part of the address: { key, example, about }. */
export const address = (text) => JSON.parse(text).parts;

/** Every key of the page: { keys, what }. `quick` are the short names of the receivers the number keys choose. */
export function shortcuts(app, quick) {
  const table = (/const SHORTCUTS = \[\n([\s\S]*?)\n  \];/.exec(app) || [, ''])[1];
  return table.split(/\n(?=    \{ keys: )/).map((row) => {
    if (row.includes('presetKinds.quick')) return { keys: quick.map((_, i) => String(i + 1)), what: quick.join(', '), names: true };
    const [, keys, what] = /\{ keys: \[(.*?)\], .*?what: say\('([^']+)'\)/.exec(row) || [];
    if (!what) throw new Error(`ways: a shortcut of src/app.js cannot be read: ${row.trim().slice(0, 80)}`);
    return { keys: [...keys.matchAll(/'([^']+)'/g)].map((m) => m[1]), what };
  });
}
/** The short names of the receivers with a number key, in its order. */
export const quick = (profiles) => Object.values(profiles).filter((p) => p.presentation.quick).sort((a, b) => a.presentation.quick - b.presentation.quick).map((p) => p.short);

const NOT_THE_RADIO = ['entity.js', 'explorer.js', 'landing.js']; // the other pages' own
/** The parts of the address the page's code asks for by name; those after the # with it. */
export function asked(root) {
  const dir = join(root, 'src');
  const page = beside(root, 'src').filter((n) => n.endsWith('.js') && !NOT_THE_RADIO.includes(n)).map((n) => readFileSync(join(dir, n), 'utf8')).join('\n');
  const found = [
    ...page.matchAll(/\b(?:(?:q|query|link|requested|to)\.(?:get|has)|num)\('([a-z]+)'\)/g),
    ...page.matchAll(/new URLSearchParams\(location\.search\)\.get\('([a-z]+)'\)/g)].map((m) => m[1]);
  const hash = [...page.matchAll(/(?:\b(?:h|rest|given)|new URLSearchParams\(location\.hash\.slice\(1\)\))\.(?:get|has)\('([a-z]+)'\)/g)].map((m) => `#${m[1]}`);
  return [...new Set([...found, ...hash])].sort();
}
