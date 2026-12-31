// What a page says while it runs (src/i18n.js): messages with their values, plural forms, and a server's
// English heard in the reader's language. The build and the Czech pages: test/i18n.test.mjs.
// Run: node --test test/words.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guards } from './guards.mjs';
import { load } from './load.mjs';

/** A page in Czech with these messages; without them, one in English. */
function page(messages) {
  globalThis.document = { getElementById: () => (messages ? { textContent: JSON.stringify(messages) } : null), documentElement: { lang: messages ? 'cs' : 'en' } };
  load('src/i18n.js');
  return globalThis.WaveglassI18n;
}

test('a message takes its values where they stand, and the form its number asks for', () => {
  const { say, word } = page({ '{1} at {2}': '{2}: {1}', '{1} radios': { one: '{1} rádio', few: '{1} rádia', many: '{1} rádia', other: '{1} rádií' }, '{1} rows': { other: '{1} řádků' }, Read: 'Číst' });
  assert.deepEqual([say('{1} at {2}', 'a', 'b'), say('{1} radios', 1), say('{1} radios', 3), say('{1} radios', '1,5'), say('{1} radios', 7), say('{1} rows', 1), word('Read'), word(446)],
    ['b: a', '1 rádio', '3 rádia', '1,5 rádia', '7 rádií', '1 řádků', 'Číst', '446']);
});
test('a value that looks like a place is a value, and an English page says the message itself', () => {
  const { say, word, heard } = page();
  assert.equal(say('{1} and {2}', '{2}', 'b'), '{2} and b');
  for (const name of ['the band {1}', '{7}']) assert.deepEqual([word(name), heard(name)], [name, name], 'a name with braces is said whole');
});
test('what is heard in a sentence is the value it was said with: the proven cases', () => {
  for (const [[before, after, said], value, line] of guards('Words', 'heardIn')) {
    const { heard } = page({ [`${before}{1}${after}`]: '<{1}>' });
    assert.equal(heard(said), value === null ? said : `<${value}>`, line);
  }
});
test('the message with the most words of its own is tried first, and a value is heard too', () => {
  const { heard } = page({ '{1} failed': 'selhalo: {1}', 'the radio {1} failed': 'rádio {1} selhalo', 'no key': 'chybí klíč' });
  assert.equal(heard('no key'), 'chybí klíč');
  assert.equal(heard('the radio attic failed'), 'rádio attic selhalo');
  assert.equal(heard('no key failed'), 'selhalo: chybí klíč');
  assert.equal(heard('something else'), 'something else');
  assert.equal(heard('parameters.width no key'), 'parameters.width chybí klíč', 'what is wrong with a field, after its name');
});
test('a browser that has no memory left is heard before the messages, which its words would fit', () => {
  const { heard } = page({ '{1} of {2}': '{1} z {2}', 'it did not load: {1}': 'nenačetlo se: {1}', 'this browser has no memory left for it': 'na to nezbývá paměť' });
  for (const said of ['Out of memory', 'out of memory', 'WebAssembly.Instance(): Out of memory: Cannot allocate Wasm memory for new instance']) {
    assert.deepEqual([heard(said), heard(`it did not load: ${said}`)], ['na to nezbývá paměť', 'nenačetlo se: na to nezbývá paměť']);
  }
  assert.equal(heard('two of three'), 'two z three');
  assert.equal(page().heard('Out of memory'), 'this browser has no memory left for it');
});
