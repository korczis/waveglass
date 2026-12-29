// The gate of project.proven-and-measured refuses what it must. Run: node test/proven.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import '../src/cushion.js';
import '../src/patience.js';
import '../src/labs/kit.js';
import '../src/keep-up.js';
import '../src/pan.js';
import '../src/stations.js';
import '../src/remote-keys.js';
import '../src/rows.js';
import '../src/radios.js';
import '../src/auto-gain.js';
import '../src/gear/state.js';
import '../src/gear/params.js';
import '../src/bands.js';
import '../src/setup-model.js';
import '../src/even-row.js';
import '../src/job-model.js';
import '../src/flipper/wire.js';
import '../src/flipper/link.js';
import '../src/gear/local.js';
import '../src/flipper/view.js';
import { byTest, differs, judge, reported, twice, unseen } from '../scripts/proven.mjs';

const check = async (name, fn) => { await fn(); console.log(`ok   ${name}`); };
const text = { 'bench/b.mjs': 'src/a.js', 'proofs/A.lean': '/-- no sorry here -/\ntheorem a : True := trivial' };
const good = { files: ['src/a.js', 'src/old.js', 'test/a.mjs', 'bench/b.mjs', 'proofs/A.lean', 'native/tests/x.rs'], baseline: ['src/old.js'], was: ['src/old.js'],
  registry: { 'src/a.js': { test: 'test/a.mjs', bench: 'bench/b.mjs', proof: 'proofs/A.lean' } }, read: (f) => text[f] };
const refused = (change, why) => assert.match(judge({ ...good, ...change }).join('\n'), why);
const entry = (e) => ({ registry: { 'src/a.js': { ...good.registry['src/a.js'], ...e } } });

check('a module with its test, benchmark and proof passes, and one with a reason for no proof', () => {
  assert.deepEqual(judge(good), []);
  assert.deepEqual(judge({ ...good, ...entry({ proof: { none: 'it only draws' } }), was: null }), []);
});
check('a new module without them is refused', () => refused({ files: [...good.files, 'native/new.rs'] }, /native\/new\.rs: no test, benchmark and proof/));
check('a test runs once for all of its modules, and one it never loads is not covered', () => {
  const by = byTest({ 'src/a.js': { test: 't.mjs' }, 'src/labs/b.js': { test: 't.mjs' }, 'src/c.js': { test: 'u.mjs' }, 'native/d.rs': { test: 'd.sh' } });
  assert.deepEqual(by, { 't.mjs': ['src/a.js', 'src/labs/b.js'], 'u.mjs': ['src/c.js'] });
  const report = '# start of coverage report\n# file | line %\n# src   |  |\n#  labs  |  |\n#   b.js | 100.00 | 100.00 | 100.00 |\n# all files | 100.00 |';
  assert.deepEqual(unseen(by['t.mjs'], report), ['src/a.js']);
  assert.deepEqual(unseen(['src/labs/b.js'], report), []);
});
check('the baseline only shrinks', () => {
  refused({ was: [] }, /added to/);
  refused({ files: good.files.filter((f) => f !== 'src/old.js') }, /src\/old\.js: gone/);
  refused({ baseline: ['src/old.js', 'src/a.js'], was: null }, /registered, so it leaves/);
});
check('a missing test, benchmark, figure, proof or module is refused', () => {
  refused(entry({ test: 'test/no.mjs' }), /its test test\/no\.mjs is not there/);
  refused(entry({ bench: 'bench/no.mjs' }), /its bench bench\/no\.mjs is not there/);
  refused({ read: (f) => (f === 'bench/b.mjs' ? '' : text[f]) }, /has no figure of it/);
  refused(entry({ proof: 'proofs/No.lean' }), /its proof proofs\/No\.lean is not there/);
  refused({ files: good.files.filter((f) => f !== 'src/a.js') }, /no module of the repository/);
});
check('a proof with a hole, or without a theorem, is refused', () => {
  const lean = (s) => ({ read: (f) => (f.endsWith('.lean') ? s : text[f]) });
  refused(lean('theorem a : False := by sorry'), /says sorry/);
  refused(lean('axiom a : False\ntheorem b : False := a'), /says axiom/);
  refused(lean('def a := 1'), /proves nothing/);
});
await check('an answer other than the proven one is named', async () => {
  const page = { remoteKeys: globalThis.WaveglassRemoteKeys, pan: globalThis.WaveglassPan, cushion: globalThis.WaveglassCushion, rows: globalThis.WaveglassRows, gain: globalThis.WaveglassAutoGain, setup: globalThis.WaveglassSetupModel, patience: globalThis.WaveglassPatience, keepUp: globalThis.WaveglassKeepUp, labs: globalThis.WaveglassLabKit };
  page.stations = globalThis.WaveglassStations;
  assert.equal(await differs(['["raster",5000,10000,26970000,26975000,26965000,26975000]'], page), '');
  assert.match(await differs(['["raster",5000,10000,26970000,26980000,26965000,26975000]'], page), /the page says 26975000,26965000,26975000/);
  assert.match(await differs(['["echo",3,2,90200000,89600000,89600000]'], page),
    /the page says 90200000/);
  assert.match(await differs(['["remoteKey","A",2,1,"B",true,false,"B"]'], page),
    /the page says A/);
  const pan = '["pan",99700000,2400000,99200000,24000000,1766000000,100000,0,1,99700000,99200000]';
  page.view = globalThis.WaveglassFlipperView;
  page.link = globalThis.WaveglassFlipperLink;
  page.selector = globalThis.WaveglassRadios;
  assert.equal(await differs(['["selector","ArrowUp",0,3,2]'], page), '');
  assert.match(await differs(['["selector","ArrowDown",2,3,1]'], page), /the page says 0/);
  const retry = '["retry",3,false,true,"NetworkError",false]';
  const frame = '["route",22,7,7,"frame"]';
  assert.equal(await differs([retry, frame], page), '');
  assert.match(await differs([retry.replace('3,', '1,')], page), /the page says true/);
  assert.match(await differs([frame.replace('22,', '4,')], page), /the page says reply/);
  assert.equal(await differs([pan, '["cushion","d",43200,0,24001]', '["cushion","c",38880,0,24001]', '["rows",1000,1]', '["rows",1100,3]'], page), '');
  assert.match(await differs(['["rows",1000,2]'], page), /the page says 1/);
  assert.match(await differs([pan.replace(/99200000]$/, '99300000]')], page), /the page says 99700000,99200000/);
  assert.equal(await differs(['["alias",150,200,-50]'], page), '');
  assert.match(await differs(['["alias",150,200,50]'], page), /the page says -50/);
  assert.equal(await differs(['["pause",0,999,1001]'], page), '');
  assert.match(await differs(['["pause",9,0,16000]'], page), /the page says 15000/);
  assert.equal(await differs(['["rest",0,40,33,7,7]', '["waits",[1,2,3,5],[2,5]]'], page), '');
  assert.match(await differs(['["waits",[1,2,3],[3]]'], page), /the page says 2/);
  Object.assign(page, { gear: globalThis.WaveglassGear, params: globalThis.WaveglassParams });
  assert.equal(await differs(['["snap",0,40,8,13,16]', '["gear",[["seen",1],["open",1],["show",1],["unseen",1],["tick",0]],"- opening74 - 1"]', '["gear",[["seen",2],["open",2],["show",2]],"- - opening75 -"]'], page), '');
  assert.match(await differs(['["snap",0,40,8,13,8]'], page), /the page says 16/);
  const climb = '["climb",[[-90,-70],[-90,-60],[-90,-5]],1,"strong"]';
  assert.equal(await differs(['["gain",0,8,16,[0,0,8,16]]'.replace('0,0,8,16', '0,0,0,0,8,8,8,8,8,8,16,16,16,16'), climb], page), '');
  assert.match(await differs([climb.replace('1,"strong"', '2,"most"')], page), /the page says 1,strong/);
  assert.equal(await differs(['["id",[0,2],1]', '["id",[],0]'], page), '');
  assert.match(await differs(['["id",[0],2]'], page), /the page says attic-2/);
  // a receiver the job names is not the saved one's: 8000 is what the radio is saved with
  page.jobs = globalThis.WaveglassJobModel;
  assert.equal(await differs(['["setting",true,null,8000,12000,12000]', '["setting",true,6000,8000,12000,6000]', '["setting",false,null,8000,12000,8000]', '["setting",false,null,null,12000,12000]'], page), '');
  assert.match(await differs(['["setting",true,null,8000,12000,8000]'], page), /the page says 12000/);
  // five lines are a row among six and none among seven, where chance makes one
  page.evenRow = globalThis.WaveglassEvenRow;
  assert.equal(await differs(['["even",960,30,125,[0,960,1920,2880,3840],6,true]', '["even",960,30,125,[0,960,1920,2880,3840],7,false]'], page), '');
  assert.match(await differs(['["even",960,30,125,[0,960,1920,2880,3840],7,true]'], page), /the page says false/);
});
{
  const report = (row) => `# src/address.js passes\n# start of coverage report\n# file | line %\n# src  |  |\n${row}# all files | 100.00 |\n# end of coverage report\n`;
  assert.deepEqual([reported(report('#  address.js | 100.00 |\n'), 'src/address.js'), reported(report(''), 'src/address.js'), reported(report('#  my-address.js | 100.00 |\n'), 'src/address.js'), reported('', 'src/address.js')], [true, false, false, false]);
  console.log('ok   a module its test never loads is not covered, though the report reads 100 %');
}
{
  // a test no job names is run by nobody: the registry's own are run by scripts/proven.mjs
  const file = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const named = `${file('.github/workflows/ci.yml')}${file('proofs/registry.json')}`;
  const alone = readdirSync(new URL('.', import.meta.url)).filter((f) => f.endsWith('.test.mjs') && !named.includes(`test/${f}`));
  assert.deepEqual(alone, [], 'no CI job runs these');
  console.log('ok   every unit test is run by a CI job');
}
{
  // lake builds what proofs/Waveglass.lean imports: a proof it leaves out is checked by nobody
  const all = readFileSync(new URL('../proofs/Waveglass.lean', import.meta.url), 'utf8').split('\n');
  const alone = readdirSync(new URL('../proofs/Waveglass/', import.meta.url)).filter((f) => f.endsWith('.lean') && !all.includes(`import Waveglass.${f.slice(0, -5)}`));
  assert.deepEqual(alone, [], 'no build checks these proofs');
  console.log('ok   every proof is built');
}
{
  // a module two joined branches both registered: JSON alone would drop one entry in silence
  const entry = (f) => `"${f}": { "test": "test/a.test.mjs", "bench": "bench/a.mjs", "proof": "proofs/Waveglass/A.lean" }`;
  assert.deepEqual(twice(`{ ${entry('src/a.js')}, ${entry('native/b.rs')} }`), []);
  assert.deepEqual(twice(`{ ${entry('src/a.js')}, ${entry('native/b.rs')}, ${entry('src/a.js')}, ${entry('src/a.js')} }`), ['src/a.js']);
  console.log('ok   a module registered twice is named');
}
