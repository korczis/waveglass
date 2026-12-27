// How the build draws its cards (scripts/og.mjs): a few at a time, each once, a refusal by its page's
// name, nothing half drawn kept, and only after everything else that can refuse the build has passed.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { crc32 } from 'node:zlib';
import { atOnce, wholePng, writeCards } from '../scripts/og.mjs';

const site = 'https://example.test/';
const page = (n, title = `T${n}`) => ({ path: `p${n}/`, title, kind: 'K', description: 'D' });
const tmp = () => mkdtempSync(join(tmpdir(), 'wg-og-'));
/** A whole PNG of 1200x630 that says `words` in a text chunk. */
function png(words) {
  const size = Buffer.alloc(13);
  size.writeUInt32BE(1200, 0);
  size.writeUInt32BE(630, 4);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), ...[['IHDR', size], ['tEXt', Buffer.from(words)], ['IEND', Buffer.alloc(0)]].flatMap(([type, data]) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [long, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    long.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return [long, body, sum];
  })]);
}
/** A renderer in shell: $8 is the file it writes, `log` its own diary, `png` draws what it is given. */
function renderer(dir, body) {
  const bin = join(dir, 'draw.sh');
  writeFileSync(join(dir, 'png.mjs'), `import { readFileSync } from 'node:fs';\nimport { crc32 } from 'node:zlib';\n${png}\nprocess.stdout.write(png(readFileSync(0, 'utf8')));\n`);
  writeFileSync(bin, `#!/bin/sh\nlog='${dir}/log'\npng() { NODE_V8_COVERAGE= '${process.execPath}' '${dir}/png.mjs' > "$8"; }\n${body}\n`, { mode: 0o755 });
  return { ext: 'png', site, bin, dir: join(dir, 'og'), drawn: join(dir, 'drawn') };
}
const lines = (dir) => (existsSync(join(dir, 'log')) ? readFileSync(join(dir, 'log'), 'utf8').trim().split('\n') : []);

test('half of the processors draw, one at least and four at most', () => {
  assert.deepEqual([1, 2, 3, 4, 7, 8, 64].map(atOnce), [1, 1, 1, 2, 3, 4, 4]);
  assert.equal(atOnce(), atOnce(undefined));
});
test('a card drawn once is copied after that, and one whose words changed is drawn', async () => {
  const dir = tmp();
  const how = renderer(dir, 'echo drawn >> "$log"; png "$@"');
  for (const title of ['X', 'X', 'Y', 'X']) assert.deepEqual(await writeCards([page(1, title)], how), ['p1']);
  assert.equal(lines(dir).length, 2);
  assert.match(readFileSync(join(how.dir, 'p1.png'), 'utf8'), />X</);
});
test('cards the pages no longer use leave the cache when only theirs are kept', async () => {
  const dir = tmp();
  const how = renderer(dir, 'echo drawn >> "$log"; png "$@"');
  await writeCards([page(1), page(2)], how);
  await writeCards([page(2), page(3)], how);
  assert.equal(readdirSync(how.drawn).length, 3, 'a build keeps what other branches drew');
  await writeCards([page(2), page(3)], { ...how, only: true });
  assert.equal(readdirSync(how.drawn).length, 2);
  await writeCards([page(2), page(3)], how);
  assert.equal(lines(dir).length, 3, 'those kept are the ones in use');
});
test('a PNG is whole only with every chunk, its sum and its end', () => {
  const whole = png('words');
  assert.ok(wholePng(whole));
  for (let n = 0; n < whole.length; n += 1) assert.equal(wholePng(whole.subarray(0, n)), false, `cut to ${n}`);
  for (let n = 0; n < whole.length; n += 1) {
    const bad = Buffer.from(whole);
    bad[n] ^= 1;
    assert.equal(wholePng(bad), false, `byte ${n} changed`);
  }
  assert.equal(wholePng(Buffer.concat([whole, Buffer.from('x')])), false, 'something after its end');
});
test('a kept card that is cut or changed is drawn again, and the cache holds it whole after that', async () => {
  const dir = tmp();
  const how = renderer(dir, 'echo drawn >> "$log"; png "$@"');
  await writeCards([page(1)], how);
  const kept = join(how.drawn, readdirSync(how.drawn)[0]);
  const good = readFileSync(kept);
  const changed = Buffer.from(good);
  changed[60] ^= 1;
  for (const [n, bad] of [good.subarray(0, 200), changed, Buffer.alloc(0)].entries()) {
    writeFileSync(kept, bad);
    await writeCards([page(1)], how);
    assert.ok(readFileSync(join(how.dir, 'p1.png')).equals(good), 'the page gets the whole one');
    assert.ok(readFileSync(kept).equals(good), 'and so does the cache');
    assert.equal(lines(dir).length, n + 2);
  }
});
test('a renderer that says all is well and leaves half a card, or none, is refused', async () => {
  const dir = tmp();
  for (const body of ['printf half > "$8"', ':']) {
    const how = renderer(dir, body);
    await assert.rejects(writeCards([page(1)], how), /left no whole PNG for the card of 'p1\/'/);
    assert.deepEqual(readdirSync(how.drawn), []);
  }
});
test('two pages with one card are drawn once, side by side or in two builds of one process', async () => {
  const dir = tmp();
  const how = renderer(dir, 'echo drawn >> "$log"; sleep 0.3; png "$@"');
  assert.deepEqual(await writeCards([page(1), page(1), page(1)], { ...how, parallel: 3 }), ['p1', 'p1', 'p1']);
  assert.equal(lines(dir).length, 1, 'the second takes what the first draws');
  const again = { ...how, drawn: join(dir, 'drawn2') };
  await Promise.all([writeCards([page(1)], again), writeCards([page(1)], again)]);
  assert.equal(readdirSync(again.drawn).length, 1);
  assert.ok(wholePng(readFileSync(join(how.dir, 'p1.png'))));
});
const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
test('the cards CI keeps are of this renderer, its libraries and the way it is called', () => {
  const dir = tmp();
  for (const d of ['bin', 'scripts']) mkdirSync(join(dir, d));
  writeFileSync(join(dir, 'bin/dpkg-query'), '#!/bin/sh\nshift 3; echo "$@" > asked; cat installed\n', { mode: 0o755 });
  const run = /id: cards\n +run: (.+)\n/.exec(ci)[1];
  const key = (installed, script) => {
    writeFileSync(join(dir, 'installed'), installed);
    writeFileSync(join(dir, 'scripts/og.mjs'), script);
    writeFileSync(join(dir, 'out'), '');
    execFileSync('bash', ['-e', '-c', run], { cwd: dir, env: { ...process.env, GITHUB_OUTPUT: join(dir, 'out'), PATH: `${join(dir, 'bin')}:${process.env.PATH}` } });
    return readFileSync(join(dir, 'out'), 'utf8');
  };
  const one = key('librsvg2-bin 2.58\n', 'a');
  assert.match(one, /^by=[0-9a-f]{16}\n$/);
  assert.equal(key('librsvg2-bin 2.58\n', 'a'), one);
  assert.notEqual(key('librsvg2-bin 2.59\n', 'a'), one, 'another renderer');
  assert.notEqual(key('librsvg2-bin 2.58\n', 'b'), one, 'called another way');
  assert.deepEqual(readFileSync(join(dir, 'asked'), 'utf8').trim().split(' ').sort(),
    ['fontconfig*', 'fonts-*', 'libcairo*', 'libfreetype*', 'libharfbuzz*', 'libpango*', 'libpixman*', 'librsvg2*']);
  const keys = [...ci.matchAll(/^ +(?:restore-)?key(?:s)?: (og-.*)$/gm)].map((m) => m[1]);
  assert.equal(keys.length, 3);
  for (const k of keys) assert.ok(k.startsWith('og-${{ steps.cards.outputs.by }}-'), k);
});
test('the gate over the pages runs every test of the cards', () => {
  const runs = /id: entity-pages\n.*\n +runs: (.+)\n/.exec(readFileSync('.ai/repo/ci/gates.yaml', 'utf8'))[1];
  const tests = readdirSync('test').filter((f) => f.endsWith('.test.mjs') && readFileSync(join('test', f), 'utf8').includes("from '../scripts/og.mjs'"));
  assert.ok(tests.includes('og.test.mjs'));
  for (const f of tests) assert.ok(runs.includes(`node test/${f}`), f);
});
test('without a renderer each card stays SVG', async () => {
  const dir = tmp();
  assert.deepEqual(await writeCards([page(1), page(2)], { dir, site, ext: 'svg', drawn: join(dir, 'drawn') }), ['p1', 'p2']);
  assert.match(readFileSync(join(dir, 'p2.svg'), 'utf8'), /^<svg/);
});
test('as many draw at a time as asked, never more, and each page gets its own card', async () => {
  const dir = tmp();
  // each says how many draw beside it, itself included
  const how = renderer(dir, `mkdir -p '${dir}/now'; : > '${dir}/now/'$$; png "$@"; sleep 0.3; ls '${dir}/now' | wc -l >> "$log"; rm '${dir}/now/'$$`);
  const pages = Array.from({ length: 9 }, (_, n) => page(n));
  assert.deepEqual(await writeCards(pages, { ...how, parallel: 3 }), pages.map((p) => p.path.slice(0, -1)));
  const beside = lines(dir).map(Number);
  assert.equal(beside.length, 9);
  assert.ok(Math.max(...beside) <= 3, `${Math.max(...beside)} at a time`);
  assert.ok(Math.max(...beside) > 1, 'they do not wait for one another');
  for (const p of pages) assert.match(readFileSync(join(how.dir, `${p.path.slice(0, -1)}.png`), 'utf8'), new RegExp(`>${p.title}<`));
});
test('a refused card is an error that names its page, no further card starts and nothing of it is kept', async () => {
  const dir = tmp();
  const how = renderer(dir, 'svg=$(cat); echo x >> "$log"; printf %s "$svg" | png "$@"; case "$svg" in *T1*) echo "bad font" >&2; exit 3;; esac');
  await assert.rejects(writeCards([page(0), page(1), page(2), page(3)], { ...how, parallel: 1 }), /refused the card of 'p1\/': bad font/);
  assert.equal(lines(dir).length, 2);
  assert.deepEqual(readdirSync(how.drawn).filter((f) => !/^[0-9a-f]{64}\.png$/.test(f)), []);
  assert.equal(readdirSync(how.drawn).length, 1, 'the one before it');
  await assert.rejects(writeCards([page(1)], { ...how, bin: '/nonexistent/rsvg' }), /refused the card of 'p1\/': .*ENOENT/);
  await assert.rejects(writeCards([page(1)], { ...how, bin: '/usr/bin/false' }), /refused the card of 'p1\/': exit 1/);
  await assert.rejects(writeCards([page(1)], renderer(dir, 'kill -9 $$')), /refused the card of 'p1\/': SIGKILL/);
});
test('a build stopped while it draws leaves no card to be copied, and the next one clears its rest away', async () => {
  const dir = tmp();
  const how = renderer(dir, 'printf half > "$8"; echo started >> "$log"; exec sleep 60');
  const child = spawn(process.execPath, ['--input-type=module', '-e',
    `import { writeCards } from ${JSON.stringify(resolve('scripts/og.mjs'))}; await writeCards(${JSON.stringify([page(1)])}, ${JSON.stringify(how)});`],
  { env: { ...process.env, NODE_V8_COVERAGE: '' }, stdio: 'ignore', detached: true });
  while (!lines(dir).length) await new Promise((r) => { setTimeout(r, 50); });
  assert.equal(readdirSync(how.drawn).filter((f) => f.endsWith('.part')).length, 1);
  const ended = new Promise((r) => { child.on('exit', r); });
  process.kill(-child.pid, 'SIGKILL'); // the group: the build and its renderer
  await ended;
  assert.deepEqual(readdirSync(how.drawn).filter((f) => f.endsWith('.png')), [], 'half a card is no card');
  const other = join(how.drawn, `${'0'.repeat(64)}.png.${process.pid}.1.part`);
  writeFileSync(other, 'another build draws it now');
  await writeCards([page(1)], { ...how, ...renderer(dir, 'png "$@"') });
  assert.match(readFileSync(join(how.dir, 'p1.png'), 'utf8'), />T1</);
  assert.deepEqual(readdirSync(how.drawn).filter((f) => f.endsWith('.part')), [other.slice(how.drawn.length + 1)], 'one that is being drawn stays');
});
test('a text without its Czech, and one nothing says, stop the build before a single card is drawn', () => {
  // the tracked tree beside the real one, so dist/ and the cache of cards are not touched
  const dir = tmp();
  const at = join(dir, 'tree');
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter((f) => f && existsSync(f));
  for (const f of files) { mkdirSync(dirname(join(at, f)), { recursive: true }); copyFileSync(f, join(at, f)); }
  for (const d of ['node_modules', 'src/wasm']) symlinkSync(resolve(d), join(at, d));
  mkdirSync(join(dir, 'bin'));
  writeFileSync(join(dir, 'bin/rsvg-convert'), `#!/bin/sh\necho "$1" >> '${dir}/log'\n[ "$1" = --version ]\n`, { mode: 0o755 });
  const words = JSON.parse(readFileSync(join(at, 'i18n/cs.json'), 'utf8'));
  delete words.messages['The radio'];
  words.messages['Nothing says this'] = 'Tohle nic neříká';
  writeFileSync(join(at, 'i18n/cs.json'), JSON.stringify(words));
  const r = spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: at, encoding: 'utf8',
    env: { ...process.env, NODE_V8_COVERAGE: '', WAVEGLASS_I18N_MISSING: '', WAVEGLASS_REVISION: '0'.repeat(40), PATH: `${join(dir, 'bin')}:${process.env.PATH}` } });
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /no translation: The radio\n/);
  assert.match(r.stderr, /nothing says: Nothing says this\n/);
  assert.deepEqual(lines(dir), ['--version'], 'the renderer was asked for its version and drew nothing');
  rmSync(dir, { recursive: true });
});
