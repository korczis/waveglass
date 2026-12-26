// The check of quotations against their sources (scripts/quotes.mjs), over documents of its own: nothing
// is fetched. Run: node --test test/quotes.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { address, citations, fetched, judge, letters, report, stands, words } from '../scripts/quotes.mjs';
import { ROOT } from '../scripts/routes.mjs';

const LONG = letters('a page of a standard. '.repeat(20));
const cite = (source, at, quote) => ({ key: 'x', cite: { source, at, quote } });
const base = {
  sources: { std: { url: 'https://a.example/std.pdf' }, plan: { url: 'https://b.example/en/' }, 'cfr47-2-202': { url: 'https://c.example', edition: 'text in force 2024-01-01' }, gone: { url: 'https://d.example' }, small: { url: 'https://e.example' } },
  records: [{ id: 'ais', none: null, facts: [cite('std', '1', 'The bit rate … 9 600 bit/s'), cite('std', '1', 'The bit rate … 9 600 bit/s'), cite('std', '2', 'never said'), cite('std', '3 (read from the figure)', 'drawn'),
    cite('plan', '/en/band/1-2; row 3', '156 – 162 MHz'), cite('cfr47-2-202', '(a)', 'Necessary bandwidth'), cite('gone', '1', 'q'), cite('small', '1', 'q')] }],
};
const pages = { 'https://a.example/std.pdf': 'The bit\nrate should be 9600 bit/s.', 'https://b.example/en/band/1-2': '156–162 MHz',
  'https://www.ecfr.gov/api/versioner/v1/full/2024-01-01/title-47.xml?part=2&section=2.202': 'Necessary band-\nwidth' };

test('a quotation is found however the document breaks its lines, and only when all of it is there', () => {
  assert.equal(letters('Fréq. &nbsp;1,5\n– kHz'), 'fre\u0301q15khz'.normalize('NFKD').replace(/\u0301/g, ''));
  assert.ok(stands('modu-lation … 0.5', letters('The modulation index is 0.5')));
  assert.ok(!stands('modulation … 0.7', letters('The modulation index is 0.5')));
  assert.equal(words('<p>a<script>x</script><b>b</b></p>').replace(/ +/g, ' '), ' a b ');
});
test('each citation is judged once, in the document that holds its text', () => {
  assert.equal(citations(base).length, 7);
  assert.equal(address('std', base.sources.std, 'clause 1'), 'https://a.example/std.pdf');
  let asked = 0;
  const read = (url) => { asked += 1; if (url === 'https://e.example') return 'moved'; if (!pages[url]) throw new Error('403'); return LONG + letters(pages[url]); };
  const found = judge(base, read);
  assert.deepEqual([found.stand, found.missing.map((c) => c.quote), found.unread.map((c) => c.source), found.drawn.length], [3, ['never said'], ['gone', 'small'], 1]);
  assert.equal(asked, 5, 'a document is fetched once');
  const said = report(found);
  assert.equal(said[0], 'not in its source: std (ais, 2): never said');
  assert.equal(said.at(-1), 'quotes: 3 stand in their source, 1 do not, 2 not read, 1 in a picture');
  assert.deepEqual(judge(base, read, ['plan']).stand, 1);
});
test('a page is read as text, and a PDF both by its columns and by its rows', () => {
  const run = (body) => (tool, args) => { if (tool === 'curl') { writeFileSync(args[args.indexOf('-o') + 1], body); return ''; } return args[1] === '-raw' ? 'a column' : 'a row'; };
  assert.equal(fetched('https://a.example', run('<p>Some <b>text</b></p>')), 'sometext');
  assert.equal(fetched('https://a.example', run('%PDF-1.7')), 'acolumn arow');
  assert.throws(() => fetched('https://a.example', () => { throw new Error('403'); }));
});
test('asked about a source nobody cites, the command judges nothing and says so', () => {
  const said = execFileSync(process.execPath, [join(ROOT, 'scripts/quotes.mjs'), 'nobody'], { encoding: 'utf8' });
  assert.equal(said, 'quotes: 0 stand in their source, 0 do not, 0 not read, 0 in a picture\n');
});
