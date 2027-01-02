// The labs of the articles (src/labs/): each task is solved by its own answer and by nothing the lab
// opens with, and what a lab computes is what the article's equations say.
// Run: node --test test/labs.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as echarts from 'echarts';
import { files, labSpec, labs, settings } from '../scripts/labs.mjs';

const { WaveglassLabKit: kit } = globalThis;
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);
const ui = { axis: (x) => x, say: (x) => x, color: ['a', 'b', 'c', 'd'], ink: 'i', muted: 'm', width: 700, height: 384, ramp: ['#000000', '#ffffff'] };
const run = (id, s) => labs[id].run(settings(labs[id], s));
// every setting a reader can reach, evenly thinned to at most `most` a control
const reach = (c, most = 5) => {
  if (c.options) return c.options.map(([v]) => v);
  const n = Math.round((c.max - c.min) / c.step);
  return Array.from({ length: Math.min(most, n + 1) }, (_, i, all = Math.min(most, n + 1) - 1) => c.min + Math.round((i * n) / all) * c.step);
};
const corners = (lab) => lab.controls.reduce((all, c) => all.flatMap((s) => reach(c).map((v) => ({ ...s, [c.name]: v }))), [{}]);

test('a file is a lab of its name, and each says what it is and what it measures', () => {
  assert.deepEqual(Object.keys(labs).sort(), files.filter((f) => f !== 'kit.js').map((f) => f.slice(0, -3)));
  for (const [id, lab] of Object.entries(labs)) {
    for (const k of ['title', 'label', 'height', 'caption']) assert.ok(lab[k], `${id}: ${k}`);
    const spec = labSpec(id, 'x.md');
    assert.ok(spec.controls.every((c) => c.name.startsWith(`${id}.`)), 'two labs of one page share no name in the address');
    assert.ok(spec.readouts.every((r) => typeof r.value === 'string' && r.value), id);
    assert.deepEqual(Object.keys(lab.run(settings(lab)).out), Object.keys(lab.outputs), id);
  }
  assert.throws(() => labSpec('nowhere', 'x.md'), /x.md: no lab nowhere \(one of /);
});
test('each word a lab draws is in the Czech catalogue', () => {
  const { messages, same } = JSON.parse(readFileSync(new URL('../i18n/cs.json', import.meta.url), 'utf8'));
  const said = new Set();
  for (const lab of Object.values(labs)) lab.option(lab.run(settings(lab)), settings(lab), { ...ui, say: (x) => { said.add(x); return x; } });
  assert.ok(said.size > 8);
  assert.deepEqual([...said].filter((x) => !messages[x] && !same.includes(x)), []);
});
test('each task is open at first, its answer is within reach and solves it', () => {
  for (const [id, lab] of Object.entries(labs)) {
    assert.ok(lab.tasks.length >= 2, id);
    for (const { ask, why, done, solution } of lab.tasks) {
      assert.ok(ask && why, id);
      assert.deepEqual(Object.keys(solution).sort(), lab.controls.map((c) => c.name).sort(), `${id}: the answer sets every control`);
      for (const c of lab.controls) {
        const v = solution[c.name];
        assert.ok(c.options ? c.options.some(([o]) => o === v) : v >= c.min && v <= c.max && Math.abs((v - c.min) / c.step - Math.round((v - c.min) / c.step)) < 1e-9, `${id}: ${c.name} can be ${v}`);
      }
      const at = (s) => done(lab.run(settings(lab, s)).num, settings(lab, s));
      assert.equal(at({}), false, `${id}: "${ask}" is solved before the reader begins`);
      assert.equal(at(solution), true, `${id}: "${ask}" is not solved by its answer`);
    }
  }
});
test('at every setting a lab draws finite numbers and says nothing odd', () => {
  for (const [id, lab] of Object.entries(labs)) {
    for (const s of corners(lab)) {
      const own = settings(lab, s);
      const d = lab.run(own);
      const { series, tooltip } = lab.option(d, own, ui);
      if (tooltip.valueFormatter) assert.match(tooltip.valueFormatter(-1.234), /^-1(\.23?)?( dB| %| M| Hz| kHz| MHz|°)?$/, id);
      assert.ok(series.every((x) => (x.data.length > 1 || id === 'mirror') && x.data.map((one) => one.value ?? one).every(([at, v]) => Number.isFinite(at) && (v === null || Number.isFinite(v)))), `${id} ${JSON.stringify(s)}`);
      assert.doesNotMatch(Object.values(d.out).join(' '), /NaN|Infinity|undefined/, `${id} ${JSON.stringify(s)}`);
    }
  }
});
test('a chart answers the pointer anywhere in it: it tells the nearest mark, unless its cells fill it whole', () => {
  for (const [id, lab] of Object.entries(labs)) {
    const own = settings(lab, {});
    const { series, tooltip } = lab.option(lab.run(own), own, ui);
    assert.ok(tooltip.trigger === 'axis' || series.every((x) => x.type === 'heatmap'), `${id}: only a mark that is hit answers`);
  }
});
test('the transform: a tone reads its own power, a block keeps its energy, and it is linear', () => {
  const n = 256;
  for (const w of Object.keys(kit.WINDOWS)) {
    const p = kit.spectrum(Float64Array.from({ length: n }, (_, i) => 0.5 * Math.cos((2 * Math.PI * 9 * i) / n)), Float64Array.from({ length: n }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 9 * i) / n)), w);
    near(p[9], 0.25, 1e-12, w);
  }
  const g = kit.gauss(3);
  const re = Float64Array.from({ length: n }, g);
  const im = Float64Array.from({ length: n }, g);
  const [x, y] = [re.slice(), im.slice()];
  kit.fft(x, y);
  const energy = (a, b) => a.reduce((s, v, i) => s + v * v + b[i] * b[i], 0);
  near(energy(x, y) / n, energy(re, im), 1e-9, 'Parseval');
  const mean = Array.from({ length: 20000 }, g);
  near(mean.reduce((a, b) => a + b) / 20000, 0, 0.03, 'the noise is centred');
  near(mean.reduce((a, b) => a + b * b) / 20000, 1, 0.05, 'and of power one');
  assert.deepEqual([kit.gauss(5)(), kit.gauss(5)()], [kit.gauss(5)(), kit.gauss(5)()], 'the same seed, the same noise');
  assert.deepEqual(kit.ordered([1, 2, 3, 4], 8), [[-4, 3], [-2, 4], [0, 1], [2, 2]]);
});
test('sampling: what the lab finds in the spectrum is where the equation puts it', () => {
  for (let fs = 50; fs <= 400; fs += 50) {
    for (let tone = -200; tone <= 200; tone += 35) {
      const d = run('sampling', { kind: 'iq', tone, fs });
      const top = d.points.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
      const off = Math.abs(top - d.num.seen);
      assert.ok(Math.min(off, fs - off) <= fs / 512, `${tone} kHz at ${fs}: ${top}, not ${d.num.seen}`);
      assert.equal(run('sampling', { kind: 'real', tone, fs }).num.seen, Math.abs(d.num.seen));
    }
  }
});
test('the window: its skirts stay under -92 dB, and its noise is two bins', () => {
  const { skirt, num } = run('leakage', { window: 'blackmanharris', apart: 30, level: -100 });
  assert.ok(skirt.filter(([k]) => Math.abs(k - 200.5) > 4.5).every(([, v]) => v < -91), 'relative to a carrier between two bins');
  near(num.enbw, 2, 0.01, 'the noise bandwidth');
});
test('folding: a filter passes 0 Hz whole, and a longer one lets less through', () => {
  const h = kit.lowpass(61, 0.05, 9);
  near(kit.gainAt(h, 0), 1, 1e-12, 'at 0 Hz');
  assert.ok(run('folding', { offset: 350, taps: 401 }).num.rejects > run('folding', { offset: 350, taps: 61 }).num.rejects + 60);
});
test('FM noise: above the threshold the lab agrees with the equation within a decibel, below it does not', () => {
  for (const dev of [25, 50, 75]) for (let cnr = 12; cnr <= 40; cnr += 4) near(run('threshold', { cnr, dev }).num.gap, 0, 1, `${dev} kHz at ${cnr} dB`);
  assert.ok(run('threshold', { cnr: 4, dev: 75 }).num.gap > 10);
});
test('stereo: the separation is 40 log cot of the pilot\'s error, and one degree leaves 70 dB, ten 30', () => {
  for (let e = 1; e <= 44; e += 1) near(run('stereo', { side: 'left', error: e }).num.separation, 40 * Math.log10(1 / Math.tan((e * Math.PI) / 180)), 0.01, `${e} degrees`);
  near(run('stereo', { side: 'left', error: 1 }).num.separation, 70, 0.5, 'one degree');
  near(run('stereo', { side: 'left', error: 10 }).num.separation, 30, 0.5, 'ten degrees');
});
test('the budget: the load is work over block, a pause is behind by its own length, and what does not fit is lost', () => {
  for (const [cost, fft] of [[60, '8192'], [100, '2048']]) {
    const { num } = run('budget', { rate: '8', fft, cost, pause: 0, hold: 50 });
    near(num.load, cost * 8e-3 + 0.05 / num.block, 1e-9, 'the share of the time');
    assert.equal(num.behind, 0, 'under its budget nothing waits');
  }
  const { num } = run('budget', { rate: '8', fft: '8192', cost: 60, pause: 100, hold: 200 });
  near(num.behind, 100 - num.block * (1 - num.load), 1e-9, 'the block of the pause pays its own spare time back');
  const over = run('budget', { rate: '20', fft: '8192', cost: 60, pause: 0, hold: 50 }).num;
  near(over.lost, over.load - 1, 0.006, 'over its budget it loses the surplus');
});
test('the readers: what waits grows as 1 - T/S, a queue that drops bounds the age, and the quick reader never pays for it', () => {
  for (const take of [200, 400]) near(run('readers', { policy: 'keep', take, room: 4 }).num.age, 20000 * (1 - 100 / take) + take, 250, `${take} ms`);
  for (let room = 1; room <= 12; room++) for (const take of [120, 300, 500]) {
    const { num } = run('readers', { policy: 'drop', take, room });
    assert.ok(num.age <= room * 100 + 2 * take, `${take} ms, room ${room}: ${num.age}`);
    near(num.lost / 200, 1 - 100 / take, 0.07, 'the share it never sees');
    assert.deepEqual([num.quick <= 105, num.still], [true, 0]);
  }
});
test('the cushion: a pause it covers is silent to the ear, and a clock drains or fills it when the equation says', () => {
  assert.equal(run('cushion', { pause: 0.5, every: 10, drift: 0 }).num.gaps, 0);
  const slow = run('cushion', { pause: 0, every: 20, drift: -5000 });
  near(slow.points.find(([, y], i, all) => i > 1 && y < all[i - 1][1] && y < 0.01)[0], 0.6 + 0.6 / 5000e-6, 3, 'dry after C / drift');
  assert.ok(slow.num.gaps >= 1 && slow.num.dropped === 0);
});
test('ways: a direct one is missing only where a port changes for each address and the other side looks at ports', () => {
  const kinds = ['open', 'address', 'port', 'symmetric'];
  for (const home of kinds) for (const away of kinds) for (const relay of ['no', 'yes']) {
    const { num } = run('ways', { home, away, relay });
    const strict = (k) => k === 'port' || k === 'symmetric';
    const none = (home === 'symmetric' && strict(away)) || (away === 'symmetric' && strict(home));
    assert.deepEqual([num.direct, num.joined], [!none, !none || relay === 'yes'], `${home}, ${away}`);
  }
  const { option } = labs.ways;
  const s = settings(labs.ways);
  const { tooltip } = option(labs.ways.run(s), s, ui);
  assert.deepEqual([tooltip.formatter([{ axisValue: -1 }]), tooltip.formatter([{ axisValue: 99 }])], ['1. the radio → the STUN server', '7. the radio → the visitor']);
});
test('recall: equal pauses keep every page in step, a chance spreads them, and no minute passes more than 30', () => {
  for (const pages of [20, 40, 60]) {
    assert.equal(run('recall', { how: 'doubling', pages, away: 60 }).num.busiest, pages);
    const { num, back } = run('recall', { how: 'chance', pages, away: 60 });
    assert.ok(num.busiest <= pages / 2, `${pages}: ${num.busiest}`);
    for (let t = 70; t < 340; t++) assert.ok(back[t + 59][1] - back[t - 1][1] <= 30, `from ${t}`);
  }
  for (const how of ['second', 'doubling', 'chance']) assert.ok(run('recall', { how, pages: 60, away: 180 }).num.last < 150, 'the picture ends after everybody is back');
  assert.ok(run('recall', { how: 'chance', pages: 20, away: 60 }).num.last <= 15, 'one pause after the radio is back');
});
test('uplink: under the line nothing waits, over it kept packets age by the surplus and dropped ones by a second', () => {
  near(run('uplink', { line: 10, listeners: 1, takes: 'sound' }).num.share, 0.2036, 1e-6, '1.536 and 0.5 Mbit/s');
  assert.equal(run('uplink', { line: 20, listeners: 4, takes: 'sound' }).num.kept, 0);
  const { num } = run('uplink', { line: 2, listeners: 2, takes: 'sound' });
  near(num.late, 1, 1e-9, 'a second at most');
  assert.ok(num.kept > (num.share - 1) * 20);
});
test('headroom: the noise the lab measures is the antenna\'s and the converter\'s added, and the ghost needs a cut or too little gain', () => {
  const floor = (s) => { const v = run('headroom', s).points.map(([, y]) => y).sort((a, b) => a - b); return v[v.length / 2]; };
  const add = (...xs) => 10 * Math.log10(xs.reduce((t, x) => t + 10 ** (x / 10), 0));
  for (const [gain, bits] of [[50, 8], [60, 8], [32, 12], [60, 16]]) {
    const step = 2 / 2 ** bits; // each of I and Q: step squared over 12
    const sum = add(-101 + gain, 10 * Math.log10(step * step / 6)) - 10 * Math.log10(2048) + 3;
    near(floor({ gain, bits: String(bits), strong: -90 }), sum, 1.2, `${gain} dB, ${bits} bits`);
  }
  assert.ok(run('headroom', { gain: 60, strong: -70, bits: '8' }).num.ghost < 3);
  for (let gain = 0; gain <= 100; gain += 4) assert.ok(run('headroom', { gain, strong: -40, bits: '8' }).num.weak < 8, `8 bits cannot do both, at ${gain} dB either`);
});
test('cascade: a cable adds its own loss, an amplifier before it hides it, one after it does not', () => {
  for (const cable of [0, 3, 6, 12]) near(run('cascade', { where: 'none', cable, gain: 15, own: 2 }).num.figure, 10 + cable, 1e-9, `${cable} dB of cable`);
  near(run('cascade', { where: 'receiver', cable: 6, gain: 30, own: 2 }).num.figure, 8, 0.1, 'the loss and the amplifier\'s own noise');
  near(run('cascade', { where: 'antenna', cable: 6, gain: 30, own: 2 }).num.figure, 2, 0.2, 'the amplifier\'s own noise alone');
  near(run('cascade', { where: 'none', cable: 0, gain: 0, own: 1 }).num.weakest, -99, 0.1, 'kTB, 10 dB and 12 dB');
});
test('glimpse: the bursts counted are the share the equation gives, and one too weak for its look is never seen', () => {
  for (const [long, look, strong] of [[20, 4, 25], [5, 4, 30], [60, 40, 20], [2, 10, 40]]) {
    const need = look * 9 / 10 ** (strong / 10);
    near(run('glimpse', { long, look, strong, times: 1 }).num.one, Math.min(1, (long + look - 2 * need) / 100), 0.001, `${long} ms in looks of ${look} ms at ${strong} dB`);
  }
  assert.deepEqual([run('glimpse', { long: 0.5, look: 20, strong: 15, times: 30 }).num.one, run('glimpse', { long: 100, look: 4, strong: 30, times: 1 }).num.one], [0, 1]);
});
test('alarm: the shares it gives are those of counted noise, with a carrier and without', () => {
  const noise = kit.gauss(11);
  for (const [averages, threshold, carrier] of [[1, 5, 3], [4, 3, 2], [8, 2, 0]]) {
    const over = [0, 0];
    const amp = Math.sqrt(2 * 10 ** (carrier / 10)); // the noise has the power 2: 1 in I and 1 in Q
    for (let i = 0; i < 20000; i++) for (const c of [0, 1]) {
      let power = 0;
      for (let k = 0; k < averages; k++) power += (noise() + c * amp) ** 2 + noise() ** 2;
      if (power / (2 * averages) > 10 ** (threshold / 10)) over[c]++;
    }
    const { num } = run('alarm', { averages: String(averages), threshold, carrier });
    near(num.alarms / 4096 / 600, over[0] / 20000, 0.012, `${averages} spectra of noise`);
    near(1 - num.missed, over[1] / 20000, 0.012, `${averages} spectra with a carrier`);
  }
});
test('calls: with the page\'s own numbers the lab writes the log the page writes', async () => {
  await import('../src/floor.js');
  await import('../src/activity.js');
  const { create, OPEN_DB, HANG_MS } = globalThis.WaveglassActivity;
  const { levels, log, EVERY } = labs.calls;
  for (const strong of [8, 10, 12, 15, 20, 30]) {
    let t = 1e6;
    const page = create({ now: () => t });
    const seen = levels(strong);
    const band = { id: 'x', width: 1000, step: 1000, plan: [{ mhz: 100.2, name: 'One' }] };
    seen.forEach((level, i) => {
      t = 1e6 + i * EVERY * 1000;
      const db = Array(64).fill(-90);
      const bin = Math.round((100.2e6 - 99.5e6) / 1e6 * 64 - 0.5);
      db[bin] = -90 + level;
      page.read({ freq: 100e6, rate: 1e6, bins: 64, db, floor: -90, peaks: [] }, band, []);
    });
    const mine = log(seen, OPEN_DB, 7, HANG_MS / 1000).map(([a, b]) => [a, b === 40 ? null : b]);
    const theirs = page.log().map((e) => [(e.from - 1e6) / 1000, e.to === null ? null : (e.to - 1e6) / 1000]).reverse();
    assert.deepEqual(mine.map((x) => x.map((v) => v && v.toFixed(1))), theirs.map((x) => x.map((v) => v && v.toFixed(1))), `${strong} dB`);
  }
});
test('taper: the equation gives the spectrum of a sampled window, and the numbers of the known ones', () => {
  const { shape } = labs.taper;
  const N = 4096;
  for (const a of [[1], [0.5, 0.5], [0.35875, 0.48829, 0.14128, 0.01168]]) for (const x of [0, 0.5, 1, 2, 2.7, 4.3, 7.5]) {
    let [re, im] = [0, 0];
    for (let n = 0; n < N; n++) {
      const w = a.reduce((sum, c, k) => sum + (k % 2 ? -c : c) * Math.cos((2 * Math.PI * k * n) / N), 0) / N / a[0];
      re += w * Math.cos((2 * Math.PI * x * n) / N); im += w * Math.sin((2 * Math.PI * x * n) / N);
    }
    near(Math.abs(shape(a, x)), Math.hypot(re, im), 1e-5, `${a.length} terms at ${x} bins`);
  }
  for (const [one, two, three, top, noise] of [[0, 0, 0, -13.3, 1], [0.5, 0, 0, -31.5, 1.5], [0.46, 0, 0, -42.7, 1.36]]) {
    const { num } = run('taper', { one, two, three });
    near(num.top, top, 0.05, 'the highest skirt'); near(num.noise, noise, 0.005, 'the noise');
  }
});
test('between: a level is read as low as the equation says, and a parabola finds the place', () => {
  const own = { rect: [1], hann: [0.5, 0.5], blackmanharris: [0.35875, 0.48829, 0.14128, 0.01168] };
  for (const [window, a] of Object.entries(own)) for (const off of [0, 0.1, 0.3, 0.5]) near(run('between', { window, off }).num.level, 20 * Math.log10(labs.taper.shape(a, off)), 0.01, `${window} at ${off}`);
  const worst = (window) => Math.max(...Array.from({ length: 101 }, (_, i) => Math.abs(run('between', { window, off: i / 100 - 0.5 }).num.curve)));
  assert.deepEqual([worst('rect') > 0.15, worst('hann') < 0.02, worst('blackmanharris') < 0.005], [true, true, true]);
});
test('a bar is as long as its bin is high: an empty one has none, though 0 dB is the top', () => {
  const own = settings(labs.between, { window: 'rect', off: 0 });
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 600, height: 400 });
  chart.setOption({ animation: false, ...labs.between.option(labs.between.run(own), own, ui) });
  const bars = chart.getModel().getSeriesByIndex(0).getData();
  const long = Array.from({ length: bars.count() }, (_, i) => Math.abs(bars.getItemLayout(i).height));
  chart.dispose();
  assert.ok(long[6] > 200, `the carrier's bar is ${long[6]} px`);
  assert.ok(long.every((h, i) => i === 6 || h < 2), String(long));
});
test('de-emphasis: 10 dB at 50 µs and 13 at 75 in mono, and stereo costs 21 dB', () => {
  const at = (sound, tau) => run('deemphasis', { sound, tau }).num;
  near(at('mono', '50').saved, 10, 0.5, '50 µs');
  near(at('mono', '75').saved, 13, 0.5, '75 µs');
  near(at('stereo', '50').level - at('mono', '50').level, 21, 0.5, 'stereo over mono');
});
test('butterfly: four passes are the transform, each frequency in the place of its digits read backwards', () => {
  const [n, noise] = [16, kit.gauss(3)];
  const [re, im] = [Array.from({ length: n }, noise), Array.from({ length: n }, noise)];
  const by = Array.from({ length: n }, (_, k) => re.reduce((sum, x, i) => { const t = (-2 * Math.PI * k * i) / n; return [sum[0] + x * Math.cos(t) - im[i] * Math.sin(t), sum[1] + x * Math.sin(t) + im[i] * Math.cos(t)]; }, [0, 0]));
  for (const len of [16, 8, 4, 2]) labs.butterfly.pass(re, im, len);
  const place = (k) => parseInt(k.toString(2).padStart(4, '0').split('').reverse().join(''), 2);
  by.forEach(([x, y], k) => { near(re[place(k)], x, 1e-9, `bin ${k}`); near(im[place(k)], y, 1e-9, `bin ${k}`); });
  for (let tone = 0; tone < n; tone++) for (let passes = 0; passes <= 4; passes++) {
    const { num, bars } = run('butterfly', { tone, passes });
    assert.equal(num.used, n >> passes, 'each pass halves the places');
    near(Math.max(...bars.map(([, v]) => v)), 2 ** passes, 1e-9, 'and doubles what is in them');
  }
  assert.equal(run('butterfly', { tone: 3, passes: 4 }).num.first, 12);
});
test('patience: a longer block lifts the carrier as the equation says, more blocks calm the noise', () => {
  // the carrier over the noise of a bin: its power times the samples over the window's noise bandwidth, and the noise itself
  for (const size of ['1024', '4096']) near(run('patience', { size, blocks: '64' }).num.over, 10 * Math.log10(1 + (Number(size) * 0.01) / 2.004), 0.8, size);
  const highest = (blocks) => { const { num } = run('patience', { size: '1024', blocks }); return num.over - num.clear; };
  assert.ok(highest('1') > 7 && highest('16') < 4 && highest('64') < 2, `${highest('1')} ${highest('16')} ${highest('64')}`);
});
test('the FFT in single precision is wrong by less than the article says', () => {
  for (const n of [64, 4096, 65536]) {
    const noise = kit.gauss(5);
    const own = [Float64Array.from({ length: n }, noise), Float64Array.from({ length: n }, noise)];
    const single = own.map((v) => Float32Array.from(v));
    const exact = single.map((v) => Float64Array.from(v));
    kit.fft(...single); kit.fft(...exact);
    let [off, all] = [0, 0];
    for (let k = 0; k < n; k++) { off += (single[0][k] - exact[0][k]) ** 2 + (single[1][k] - exact[1][k]) ** 2; all += exact[0][k] ** 2 + exact[1][k] ** 2; }
    const db = 10 * Math.log10(off / all);
    if (process.env.SAY) console.log(n, db);
    assert.ok(db < -135, `${n}: ${db} dB`);
  }
});
test('dwell: tones part at 2.7 bins, pulses at half a block, as the article says', () => {
  for (const [size, tones] of [['256', 14], ['512', 6], ['1024', 4]]) {
    const bins = (tones * 1e3 * Number(size)) / 1e6;
    assert.ok(bins > 2.7 && run('dwell', { size, tones, pulses: 1 }).num.tones >= 3, `${size}: ${bins} bins part`);
    assert.ok(run('dwell', { size: String(size / 2), tones, pulses: 1 }).num.tones < 3, `${size / 2}: ${bins / 2} bins do not`);
  }
  for (const [size, pulses] of [['512', 0.3], ['1024', 0.6]]) {
    assert.ok(run('dwell', { size, tones: 40, pulses }).num.pulses >= 3, `${size}: ${pulses} ms part`);
    assert.ok(run('dwell', { size: String(size * 2), tones: 40, pulses }).num.pulses < 3, `${size * 2}: ${pulses} ms do not`);
  }
  const d = run('dwell', { size: '512' });
  const { tooltip } = labs.dwell.option(d, settings(labs.dwell, { size: '512' }), ui);
  assert.match(tooltip.formatter({ data: d.cells[40] }), /^-?\d+ dBFS$/);
});
test('shades: the bars wear the waterfall\'s own colours, and only the rainbow turns back', () => {
  for (const ramp of ['dark', 'light', 'grey', 'rainbow']) assert.equal(run('shades', { ramp }).num.back > 0.1, ramp === 'rainbow', ramp);
  const own = settings(labs.shades, { ramp: 'light' });
  const [bars] = labs.shades.option(labs.shades.run(own), own, ui).series;
  assert.equal(bars.itemStyle.color({ dataIndex: 0 }), 'rgb(248,250,252)');
  near(kit.lightness([255, 255, 255]), 100, 1e-3, 'white'); assert.equal(kit.lightness([0, 0, 0]), 0);
  near(kit.lightness([119, 119, 119]), 50, 0.1, 'the middle grey');
});
test('mixer: a turning number shifts the band whole, a cosine halves it and sends it both ways', () => {
  const { mix, station } = labs.mixer;
  const x = station({ at: 200, level: -40 }, 1);
  const p = (y) => kit.ordered(kit.spectrum(...y), 1024).map(([, v]) => v);
  const [before, moved, both] = [p(x), p(mix(x, 130, 'turning')), p(mix(x, 130, 'cosine'))];
  const at = (f) => 512 + f; // a bin is 1 kHz
  for (let k = -15; k <= 15; k++) {
    near(moved[at(70 + k)], before[at(200 + k)], 1e-15, `line ${k} moved`);
    near(both[at(70 + k)], before[at(200 + k)] / 4, 1e-15, `line ${k}, half as high in one place`);
    near(both[at(330 + k)], before[at(200 + k)] / 4, 1e-15, 'and in the other');
  }
  near(run('mixer', { osc: 200 }).num.weak, -40, 0.1, 'the channel holds the station whole');
  const n = run('mixer', { by: 'cosine', osc: 200 }).num;
  near(n.strong - n.weak, 20, 0.2, 'and with a cosine the strong one lies over it');
  assert.equal(run('mixer', { osc: -400 }).num.place, -424, 'past the edge it is on the other side');
  assert.equal(run('mixer', { osc: 0 }).out.weak, '—');
});
test('drift: a table is off by half a step at most, a turned number by a rounding a sample, waveglass by those of one block', () => {
  for (const at of [300, -1234, 777, 3001]) {
    const end = (made) => run('drift', { made, at }).num;
    const dB = (x) => 20 * Math.log10(x);
    const table = end('table').end;
    assert.ok(table < dB(Math.PI / 1024) + 0.01 && table > dB(Math.PI / 1024) - 6, `${at}: ${table}`);
    assert.ok(end('single').end < dB(2 ** 20 * 2 * 2 ** -24), `${at}: single`);
    assert.ok(end('double').end < dB(2 ** 20 * 2 * 2 ** -53), `${at}: double`);
    assert.ok(end('restart').end < dB((2 ** 15 * 4 + 2 * Math.PI * 2 ** 20 * Math.abs(at / 8000) * 2) * 2 ** -53), `${at}: restart ${end('restart').end}`);
  }
  assert.equal(run('drift', { made: 'table', at: 2000 }).out.end, '< -260 dB', 'a quarter of the rate is in the table itself');
});
test('stages: the filters are as long as the library makes them, and hold back what the article says', () => {
  const { plan } = labs.stages;
  assert.deepEqual(plan([5, 2, 2], 90).map((x) => x.taps), [37, 19, 41], 'as algoglyph plans 8 MS/s');
  assert.deepEqual(plan([20], 90).map((x) => x.taps), [383]);
  near(run('stages', { order: '5-2-2' }).num.work, 181.6, 0.05, 'waveglass'); near(run('stages', { order: '20' }).num.work, 306.4, 0.05, 'one stage');
  near(run('stages', { order: '10-2' }).num.work, 175.2, 0.05, 'the cheapest');
  const own = settings(labs.stages, { order: '5-2-2' });
  const [bars] = labs.stages.option(labs.stages.run(own), own, ui).series;
  assert.deepEqual(bars.data.map(([i, value]) => bars.label.formatter({ value: [i, value] })), ['118', '30', '33', '182'], 'each stage and all together, as the article counts');
  assert.deepEqual(bars.data.map(([i]) => bars.itemStyle.color({ dataIndex: i }) === ui.color[0]), [true, true, true, false], 'the sum stands apart');
  for (const order of ['20', '10-2', '5-4', '5-2-2', '2-5-2', '2-2-5', '2-10']) for (const x of plan(order.split('-').map(Number), 90)) {
    const h = kit.lowpass(x.taps, (110 + x.stop) / 2 / x.rate, 0.1102 * (90 - 8.7));
    const worst = Math.max(...Array.from({ length: 400 }, (_, i) => kit.db(kit.gainAt(h, (x.stop + ((x.rate / 2 - x.stop) * i) / 399) / x.rate), -200)));
    assert.ok(worst < (order === '5-2-2' ? -88 : -85), `${order}, ${x.rate} by ${x.down}: ${worst} dB`);
    assert.ok(Math.abs(kit.db(kit.gainAt(h, 110 / x.rate))) < 0.01, 'the station passes whole');
  }
});
test('cut: the ripple of a cut wave stays, Kaiser\'s fade lowers it, and the broadcast filter holds back what the article says', () => {
  for (const taps of [35, 75, 151, 201]) near(run('cut', { taps, beta: 0 }).num.ripple, -21, 0.5, `${taps} coefficients`);
  const own = run('cut', { taps: 35, beta: (0.1102 * (80 - 8.7)).toFixed(2) }).num;
  near(own.held, 78, 0.5, 'broadcast'); assert.equal(own.delay, 42.5);
  for (const a of [60, 70, 80, 90]) assert.ok(run('cut', { taps: 151, beta: 0.1102 * (a - 8.7) }).num.ripple < 3 - a, `${a} dB`);
});
test('width: a neighbour takes over, a narrow channel costs stereo, and a weak station lives longer in it', () => {
  const at = (s) => run('width', { snr: 30, ...s }).num;
  const alone = at({ width: 220, level: -40 }); const beside = at({ width: 220, level: 20 }); const narrow = at({ width: 160, level: 20 });
  near(alone.sound, 60, 1, 'alone'); near(beside.sound, 4, 1, 'with the neighbour'); near(narrow.sound, 58, 1, 'narrowed');
  near(narrow.stereo, 36, 1, 'its stereo'); near(at({ width: 160, level: -40 }).stereo, 37, 1, 'without the neighbour');
  near(at({ width: 100, level: 20 }).stereo, 18, 1, 'too narrow');
  assert.ok(at({ width: 120, level: -40, snr: 0 }).sound > at({ width: 220, level: -40, snr: 0 }).sound + 5, 'fewer clicks');
});
test('turn: the angle is read right up to half a turn, and a station a whole rate away stands still', () => {
  const at = (rate, swing, off) => run('turn', { rate, swing, off }).num;
  near(at('400', 75, 0).step, 67.5, 0.1, 'a full swing');
  for (const [rate, half] of [['400', 200], ['200', 100], ['100', 50]]) for (const swing of [5, 25, 45]) for (const off of [0, 40, 100, 150]) {
    const d = at(rate, swing, off);
    if (off + swing < half - 5) { assert.equal(d.wrong, 0, `${rate} ${swing} ${off}`); near(d.mean, off, 1e-6, 'the mean is the distance'); }
    if (off + swing > half + 5) assert.ok(d.wrong > 0, `${rate} ${swing} ${off}`);
  }
  near(at('100', 5, 100).mean, 0, 1e-6, 'a whole rate away');
});
test('echo: no echo to speak of does no harm, the article\'s figures, and the spike of its equation', () => {
  const at = (strength, way, move = 0) => run('echo', { strength, way, move }).num;
  near(at(-6, 3).harm, 2.7, 0.05, 'half as strong'); near(at(-6, 3).spike, 4, 0.5, 'its false frequency');
  near(at(-1, 3).harm, 7.3, 0.05, 'nearly as strong'); near(at(-1, 3).spike, 28, 0.5, 'its false frequency'); near(at(-1, 3).dip, 25, 0.5, 'its level');
  near(at(-20, 3).harm, 0.5, 0.05, 'weak');
  for (const strength of [-20, -12, -6]) { const a = 10 ** (strength / 20); const apart = 2 * 75 * Math.sin((Math.PI * 1e3 * 6) / 299792.458); assert.ok(at(strength, 6).spike <= (apart * a) / (1 - a) + 0.1, `${strength} dB`); }
  assert.ok(at(-1, 0.5, 1.5).harm > 50 * at(-1, 0.5, 0).harm, 'half a wave decides near by'); assert.ok(at(-1, 0, 0).harm < 1e-6, 'no delay');
});
test('voice: the sound follows the modulation and the carrier, and past 100 % the length folds it', () => {
  const at = (depth, cn) => run('voice', { depth, cn }).num;
  for (const depth of [25, 50, 80, 100]) for (const cn of [20, 30, 40]) near(at(depth, cn).length, cn + 20 * Math.log10(depth / 100), 0.3, `${depth} % at ${cn} dB`);
  near(at(80, 20).length, 18.1, 0.05, 'the article'); near(at(80, 0).length, -3.2, 0.05, 'a weak station'); near(at(80, 0).known, -1.6, 0.05, 'the carrier known');
  assert.ok(at(120, 40).length < 19 && at(120, 40).known > 41, 'folded');
  near(at(80, -3).length - at(80, -6).length, 4.3, 0.1, 'one decibel costs more than one'); near(at(100, 30).carrier, 100 / 1.5, 1e-9, 'two thirds');
});
test('carrier: what waveglass lets through of a fade, and what a faster hold does to a tone', () => {
  const at = (tau, beat, tone) => run('carrier', { tau, beat, tone }).num;
  near(at('50', 1, 100).wander, 3.6, 0.05, 'the article'); near(at('50', 1, 100).harm, 1, 0.05, 'its distortion'); near(at('5', 1, 100).harm, 9.2, 0.1, 'too fast');
  near(at('1000', 1, 100).wander, 12, 0.2, 'too slow: the whole fade');
  for (const [tau, tone] of [['2', 100], ['5', 50], ['50', 50]]) near(at(tau, 1, tone).lost, 10 * Math.log10(1 + 1 / (2 * Math.PI * tone * Number(tau) / 1e3) ** 2), 0.6, `${tau} ms at ${tone} Hz`);
});
test('treble: both sides alike leave nothing, America in Europe is 3 dB too bright, and 48 kS/s is too slow for the filter', () => {
  const at = (sent, read, rate = '400') => run('treble', { sent, read, rate }).num;
  for (const tau of ['50', '75', '0']) { near(at(tau, tau).mid, 0, 0.03, tau); near(at(tau, tau).top, 0, 0.03, tau); }
  near(at('75', '50').mid, 3.3, 0.05, 'too bright'); near(at('50', '75').mid, -3.3, 0.05, 'too dull'); near(at('50', '50', '48').top, 1.4, 0.05, 'too slow');
  near(at('50', '50').hiss, 10.2, 0.05, 'Europe'); near(at('75', '75').hiss, 13.2, 0.05, 'America'); assert.equal(at('50', '0').hiss, 0);
});
test('bargain: the noise saved is the closed form, an orchestra pays little and an even programme nearly all', () => {
  const at = (fall, tau) => run('bargain', { fall, tau }).num;
  for (const tau of [50, 75, 150]) { const b = 2 * Math.PI * tau * 1e-6; const w = 15e3; near(at(6, tau).gain, 10 * Math.log10((w ** 3 / 3) / ((w - Math.atan(b * w) / b) / b ** 2)), 0.01, `${tau} µs`); }
  near(at(9, 50).cost, 0.8, 0.05, 'an orchestra'); near(at(0, 50).cost, 9.2, 0.05, 'an even programme'); assert.equal(at(9, 0).left, 0);
});
test('lock: the loop of waveglass is there in a thirtieth of a second and trembles as its equation says', () => {
  const at = (hz, off, over) => run('lock', { hz, off, over }).num;
  assert.ok(at('20', 2, 20).time < 1e3 / 30); assert.equal(at('2', 10, 20).time, Infinity);
  for (const hz of ['5', '20', '50']) for (const over of [10, 20, 30]) {
    const door = Math.PI * Number(hz) * (Math.SQRT1_2 + 1 / (4 * Math.SQRT1_2));
    const said = (Math.sqrt((door / 1e3) * 10 ** (-over / 10)) * 180) / Math.PI;
    assert.ok(Math.abs(at(hz, 2, over).shake / said - 1) < 0.3, `${hz} Hz at ${over} dB: ${at(hz, 2, over).shake} of ${said}`);
  }
});
test('share: what waveglass takes keeps 38 dB, and full stereo needs 59', () => {
  const at = (snr, part) => run('share', { snr, part }).num;
  for (const snr of [40, 45, 50, 55]) { const { own } = at(snr, 0); near(at(snr, own).left, 38, 1e-6, `${snr} dB`); }
  near(at(50, 0).own, 36, 0.5, 'the article'); near(at(38, 100).left, 17.3, 0.05, 'all of it on a weak station'); near(at(50, 36).apart, 6.5, 0.1, 'how far apart');
  assert.equal(at(35, 0).own, 0); assert.equal(at(59, 0).own, 100); assert.ok(at(58, 0).own < 100);
});
test('block: each single hit is mended to what was sent, each block of two hits is found, and one pair in nine is mended wrongly', () => {
  const at = (hits, a = 5, b = 16, mend = 'yes') => run('block', { hits, at: a, and: b, mend });
  assert.equal(at('0').num.state, 'whole'); assert.equal(at('0').out.text, 'OK'); assert.equal(at('0').out.rest, '0000000000');
  for (let a = 1; a < 26; a++) { assert.equal(at('1', a).num.state, 'mended'); assert.equal(at('1', a).out.text, 'OK'); assert.equal(at('1', a, 16, 'no').num.state, 'lost'); }
  let [pairs, wrong] = [0, 0];
  for (let a = 1; a < 26; a++) for (let b = a + 2; b < 26; b++) { const { num } = at('2', a, b); assert.notEqual(num.state, 'whole'); pairs++; if (num.state === 'mended') wrong++; }
  assert.deepEqual([pairs, wrong], [276, 31]);
  const { tooltip: { formatter }, series: [{ itemStyle: { color } }] } = labs.block.option(at('1'), {}, ui);
  assert.deepEqual([4, 5, 6, 7].map((dataIndex) => color({ dataIndex })), ['b', 'b', 'a', 'a'], 'the bits hit at 5 and 6');
  assert.deepEqual([formatter([{ data: [3, 1] }]), formatter([{ data: [4, -1] }])], ['3: 1', '4: 0']);
});
test('letters: a bit equals the noise at 50 dB in mono, twice the swing is 6 dB, and the name comes as the article says', () => {
  const at = (snr, swing, mend) => run('letters', { snr, swing, mend }).num;
  near(at(50, 2, 'no').over, 0, 0.05, 'even'); near(at(50, 4, 'no').over, 6.02, 0.05, 'twice the swing'); near(1 / at(50, 2, 'no').p, 12.7, 0.1, 'one in 13');
  near(at(54, 2, 'no').blocks, 71, 0.5, 'whole'); near(at(54, 2, 'yes').blocks, 95, 0.5, 'mended'); near(at(54, 2, 'no').name, 3, 0.1, 'without mending'); near(at(54, 2, 'yes').name, 1.2, 0.05, 'with it');
  assert.ok(at(48, 2, 'yes').name > 120); near(at(70, 2, 'yes').name, 0.876, 0.001, 'nothing wrong'); assert.equal(run('letters', { snr: 40, swing: 1 }).out.name, '> 600 s');
});
test('hush: nothing at 38 dB, 4.8 kHz at 30, and never below 3 kHz', () => {
  const at = (snr, tau = '50') => run('hush', { snr, tau }).num;
  assert.equal(at(38).corner, 15e3); assert.equal(at(38).gain, 0); near(at(30).corner, 4800, 60, '30 dB'); near(at(30).after, 36.8, 0.05, 'after'); assert.equal(at(22).corner, 3e3); near(at(22).gain, 10.7, 0.05, 'the most');
  for (const tau of ['50', '75']) for (let s = 20.5; s <= 45; s += 0.5) assert.ok(at(s, tau).corner >= at(s - 0.5, tau).corner, `${s} dB`);
});
test('breath: slower times move the treble less, longer bars move it more, and it stays between 3 and 15 kHz', () => {
  const at = (cut, open, bar) => run('breath', { cut, open, bar }).num;
  for (const bar of [0.5, 1, 2, 4]) { assert.ok(at('0.5', '2', bar).swing < at('0.1', '0.1', bar).swing); assert.ok(at('0.1', '0.1', bar).low >= 3); assert.ok(at('0.1', '0.1', bar).high <= 15); }
  assert.ok(at('0.5', '2', 4).swing > at('0.5', '2', 1).swing);
});
test('images: the held sample is the formula of the article, a line its square, and the filter leaves nothing', () => {
  const at = (tone, how) => run('images', { tone, how }).num;
  near(at(10, 'hold').worst, 20 * Math.log10(Math.abs(Math.sin((3 * Math.PI * 70) / 240) / (3 * Math.sin((Math.PI * 70) / 240)))), 0.01, 'held'); near(at(10, 'line').worst, 2 * at(10, 'hold').worst, 0.01, 'a line'); assert.equal(at(10, 'line').at, 22);
  near(at(1, 'line').worst, -73, 0.6, 'a low tone'); for (let f = 1; f <= 15; f++) { assert.ok(at(f, 'filter').worst < -72); near(at(f, 'filter').kept, 0, 0.1, `${f} kHz`); } assert.ok(at(19, 'filter').kept < -72);
  assert.equal(run('images', { tone: 30, how: 'line' }).out.kept, '–');
});
test('ratio: three to five with 307 numbers and 4.9 million, and a disc costs memory instead of work', () => {
  const at = (rate, stop = 18.5, atten = '72') => run('ratio', { rate, stop, atten }).num;
  assert.deepEqual([at('80').up, at('80').down, at('80').stored, at('80').each], [3, 5, 307, 103]); near(at('80').work, 4.94, 0.01, 'the work'); assert.equal(at('80', 33).stored, 61); assert.equal(at('80', 18.5, '96').stored, 422);
  assert.deepEqual([at('44.1').up, at('44.1').down], [160, 147]); assert.ok(at('44.1').stored > 25 * at('80').stored); assert.ok(at('44.1').work < at('80').work);
});
test('parcel: the swing, the rule of Carson and the width the article measures, and what an overdriven station loses', () => {
  const at = (mono, side, tone, text = 2) => run('parcel', { mono, side, tone, text }).num;
  const a = at(40, 25, 1); near(a.peak, 73.6, 0.5, 'the swing'); near(a.carson, 2 * (a.peak + 58.3), 1.5, 'its rule'); near(a.wide, 154, 2, 'the width'); assert.ok(a.lost < 1);
  assert.ok(at(0, 65, 15).wide > at(65, 0, 15).wide + 10, 'the difference makes it wide'); assert.ok(at(0, 65, 1).lost <= 0.55); assert.ok(at(75, 75, 15).lost > 10);
});
test('horizon: 67 km, sixteen times less at twice the distance, 6 dB for twice the mast, and the example of the article', () => {
  const at = (power, mast, place, away) => run('horizon', { power, mast, place, away }).num;
  near(at('1', 200, 'window', 40).edge, 4.12 * (Math.sqrt(200) + 2), 0.01, 'the horizon'); near(at('1', 200, 'window', 40).here, 36, 0.5, 'the example'); near(at('1', 200, 'window', 40).full, 47, 0.7, 'full stereo');
  near(at('1', 100, 'window', 20).here - at('1', 100, 'window', 40).here, 40 * Math.log10(2), 0.01, 'twice as far'); near(at('1', 400, 'window', 60).here - at('1', 200, 'window', 60).here, 20 * Math.log10(2), 0.01, 'twice as high');
  near(at('1', 200, 'window', 40).here - at('1', 200, 'room', 40).here, 20, 0.1, 'the room');
});
test('fit: 43 dB in 12 kHz for either swing, a ship gains 5 dB with 16, and a narrow channel holds off a neighbour 30 dB stronger', () => {
  const at = (far, width, level = -40, cn = 40, next = '12.5') => run('fit', { far, width, next, level, cn }).num;
  near(at('2.5', 12).voice, 43, 0.6, 'a handheld'); assert.ok(at('2.5', 12).gain < 0.15); assert.ok(at('5', 16).voice - at('5', 12).voice > 5, 'a ship');
  near(at('2.5', 12, 30).voice, 20, 0.6, 'the neighbour'); near(at('2.5', 6, 30).voice, 32, 0.6, 'kept out'); assert.ok(at('2.5', 7, -40, 6).voice > at('2.5', 12, -40, 6).voice + 3);
});
test('rival: the table of the article, 6 dB for twice the swing, and AM longest at the edge', () => {
  const at = (cn, drive = 80) => run('rival', { cn, drive }).num;
  for (const [cn, ...three] of [[30, 30, 31, 38], [20, 20, 21, 28], [12, 12, 13, 20], [6, 5, 3, 4], [2, 0, -9, -6]]) ['am', 'small', 'large'].forEach((k, i) => near(at(cn)[k], three[i], 0.6, `${k} at ${cn} dB`));
  near(at(30).large - at(30).small, 20 * Math.log10(2), 0.8, 'twice the swing'); near(at(24).am - at(24, 20).am, 20 * Math.log10(4), 0.3, 'a quarter of the voice');
});
test('pair: AM keeps the second voice as much weaker as its carrier, FM pushes it down, and equal ones spoil FM', () => {
  const at = (weak, apart = 0) => run('pair', { weak, apart }).num;
  for (const w of [-3, -6, -10, -20]) { near(at(w).am, w, 0.02, `${w} dB in AM`); assert.ok(at(w).fm < w - 12, `${w} dB in FM`); }
  near(at(-6, 300).am, -8.2, 0.5, 'beside the whistle'); near(at(-6, 300).whistle, -4.4, 0.2, 'the whistle'); near(at(-6, 300).rest, -9.2, 0.2, 'the rest'); near(at(-6, 300).fm, -21.4, 2, 'the second in FM'); assert.ok(at(0, 1000).rest > 0);
});
test('hollow: what the two ways leave is the formula of the article, and a hollow on the carrier folds the voice', () => {
  const at = (late, weak, angle, tone = 500, depth = 60) => run('hollow', { late, weak, angle, tone, depth }).num;
  const a = (db) => 10 ** (-db / 20);
  for (const w of [1, 3, 6]) { near(at(1, w, 180).carrier, 20 * Math.log10(1 - a(w)), 0.01, `${w} dB, the carrier`); near(at(1, w, 0).loud, 20 * Math.log10((1 - a(w)) / (1 + a(w))), 0.02, `${w} dB, the voice`); }
  near(at(1, 1, 0).loud, -25, 0.3, 'the voice in the hollow'); near(at(1, 6, 180).harm, 39, 0.5, 'nearly four tenths'); near(at(1, 3, 180).harm, 74, 0.5, 'more than two thirds'); assert.ok(at(0, 1, 180).harm < 0.01, 'the whole channel sinks');
});
test('evword: the clock comes from the shortest pulses, a pulse too long ends where the equation says, a splinter does no harm, and too many of them end it', () => {
  const at = (unit, wide = 0, over = 30) => run('evword', { unit, wide, over }).num;
  for (const u of [175, 300, 450, 575]) { near(at(u).unit, u, u * 0.02, `${u} µs`); assert.equal(at(u).right, 4, `${u} µs`); }
  for (const u of [250, 300, 500]) { // the gap 1 - e over the measured 1 + e has to stay at 0.65
    const most = u * (0.35 / 1.65);
    assert.equal(at(u, Math.floor(most / 10 - 0.5) * 10).right, 4, `${u} µs`); assert.equal(at(u, Math.ceil(most / 10 + 0.5) * 10).right, 0, `${u} µs`);
  }
  assert.equal(at(100).known, false); assert.equal(at(700).known, false);
  assert.deepEqual([at(300, 0, 14).right, at(300, 0, 9).right, at(300, 0, 7).right], [4, 4, 0]);
  assert.deepEqual([at(300, 0, 6).known, at(300, 0, 6).runs > 250], [false, true], 'more than a quarter would go: the burst stays as it came');
  const { tooltip: { formatter }, yAxis: { axisLabel } } = labs.evword.option(run('evword', {}), {}, ui);
  assert.deepEqual([formatter([{ data: [1, 3] }]), axisLabel.formatter(10)], ['1.00 : 3.00', '10']);
  assert.equal(run('evword', { over: 6, unit: 100, wide: 0 }).num.right, 0);
});
test('evrepeat: three of four words is the sum of the article, and one word is e to the overlap', () => {
  for (const often of [0, 3, 6, 12]) for (const long of [1, 10, 40]) {
    const { q, read } = run('evrepeat', { words: 4, often, long, need: '3' }).num;
    near(q, Math.exp((-often * (38.4 + long)) / 1000), 1e-12, 'a word'); near(read, 100 * (4 * q ** 3 * (1 - q) + q ** 4), 1e-9, 'three of four');
    near(run('evrepeat', { words: 4, often, long, need: '1' }).num.read, 100 * (1 - (1 - q) ** 4), 1e-9, 'one of four');
  }
});
test('evtwins: the classic of 23 people holds, and 20 bits are even at about 1200', () => {
  const at = (devices, bits) => run('evtwins', { devices, bits }).num;
  let none = 1; for (let i = 1; i < 24; i++) none *= 1 - i / 256; near(at(24, '8').two, 100 * (1 - none), 1e-9, 'one by one');
  near(at(1206, '20').two, 50, 0.1, 'even'); near(at(200, '20').two, 100 * (1 - Math.exp((-200 * 199) / 2 ** 21)), 0.01, 'the approximation'); near(at(200, '20').mine, (100 * 199) / 2 ** 20, 1e-4, 'mine');
  assert.equal(at(300, '8').two, 100);
});
test('htword: every word is read from the gap, and from the pulse equal neighbours stand upside down', () => {
  for (let word = 1; word < 4095; word++) {
    const s = { address: word >> 4, buttons: word & 15 };
    const { num, out } = run('htword', { ...s, first: 'gap' });
    assert.ok(num.right, String(word)); const bits = word.toString(2).padStart(12, '0'); assert.equal(out.read, bits);
    near(num.on, (100 * (1 + [...bits].reduce((a, b) => a + (b === '1' ? 1 : 2), 0))) / 73, 1e-9, bits);
    if (word % 16 === 1) { const wrong = run('htword', { ...s, first: 'pulse' }).out.read; for (let i = 1; i < 12; i++) assert.equal(wrong[i], bits[i - 1] !== bits[i] ? '–' : bits[i] === '1' ? '0' : '1', bits); }
  }
  assert.equal(run('htword', { address: 163, buttons: 14, first: 'pulse' }).out.read, '0–––11–0000–');
  assert.deepEqual([0, 4095].map((w) => run('htword', { address: w >> 4, buttons: w & 15, first: 'gap' }).num.whole), [false, false]);
  assert.equal(labs.htword.option(run('htword', {}), {}, ui).tooltip.formatter([{ data: [3, 1] }]), '3: 1');
});
test('htpilot: the words part where 36 units reach the wait, and the example of the data sheet comes after 111 ms', () => {
  const at = (unit, quiet, words) => run('htpilot', { unit, quiet, words }).num;
  for (const quiet of [10, 25, 35]) for (let unit = 150; unit <= 1000; unit += 50) assert.equal(at(unit, quiet, 4).words, (36 * unit) / 1000 < quiet ? 4 : 1, `${unit} µs, ${quiet} ms`);
  near(at(330, 25, 4).late, (4 * 73 - 36) * 0.33 + 25, 1e-9, 'the reading'); near(at(330, 10, 4).late, (3 * 73 - 36) * 0.33 + 10, 1e-9, 'the third burst'); near(at(330, 25, 60).late, at(330, 25, 60).words * 73 * 0.33 - 36 * 0.33, 1e-9, 'a burst cut at its longest');
  const record = readFileSync(new URL('../protocols/ht12e.rhai', import.meta.url), 'utf8');
  const slowest = Number(/unit: \[\d+, (\d+)\]/.exec(record)[1]);
  assert.deepEqual([slowest, slowest + 10].map((unit) => run('htpilot', { unit, quiet: 25, words: 4 }).out.late === '–'), [false, true], 'the slowest clock the record takes'); assert.ok(at(330, 25, 60).words * 73 * 0.33 <= 1250 + 36 * 0.33);
  const { series: [{ markLine: { label } }] } = labs.htpilot.option(run('htpilot', {}), {}, ui);
  assert.deepEqual([label.formatter({ data: { yAxis: 3 } }), label.formatter({ data: { xAxis: 1 } })], ['three words', '']);
});
test('htneighbours: twelve neighbours, as the article counts them', () => {
  const at = (others, lazy, mine) => run('htneighbours', { others, lazy, mine }).num;
  near(at(12, 30, 'factory').any, 98.7, 0.1, 'as they came'); near(at(12, 30, 'own').any, 100 * (1 - (1 - 0.7 / 256) ** 12), 1e-9, 'by chance'); near(at(1, 0, 'factory').each, 100 / 256, 1e-9, 'nobody left them');
});
test('htpcut: the shares are the areas of the two laws, and the cut of waveglass is 70 % at 8 dB', () => {
  const at = (over, cut) => run('htpcut', { over, cut }).num;
  for (const over of [6, 8, 12]) {
    near(at(over, 40).gap, 100 * Math.exp(-(10 ** (over / 10)) * 0.16), 1e-9, 'a gap');
    let [r, wrong] = [kit.gauss(over), 0]; const s = Math.sqrt(10 ** (-over / 10) / 2); for (let i = 0; i < 2e5; i++) if (Math.hypot(1 + s * r(), s * r()) < 0.7) wrong++;
    near(at(over, 70).pulse, wrong / 2e3, 0.4, `drawn at ${over} dB`);
  }
  near(at(8, 50).own, 70, 0.5, 'the cut'); const best = Array.from({ length: 81 }, (_, i) => [at(8, 10 + i).both, 10 + i]).sort(([a], [b]) => a - b)[0][1]; near(best, 66, 1, 'the best');
});
test('htpguard: each kind of proof lets through what a count over drawn words finds', () => {
  const at = (wrong, proof) => run('htpguard', { wrong, proof }).num.pass;
  near(at(2, 'none'), 43.2, 0.05, 'nothing'); near(at(2, 'tail'), 35.4, 0.05, 'the end'); near(at(2, 'sum'), 0.43, 0.005, 'four bits'); near(at(2, 'three'), 0.0044, 1e-4, 'three');
  const rest = Array.from({ length: 28 }); for (let i = 0, r = 1; i < 28; i++) { rest[i] = r; r = (r << 1) ^ (r & 8 ? 0b10011 : 0); }
  let seed = 9; const draw = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  let through = 0; const N = 2e5; for (let k = 0; k < N; k++) { let [r, hits] = [0, 0]; for (let i = 0; i < 28; i++) if (draw() < 0.1) { r ^= rest[i]; hits++; } if (hits && r === 0) through++; }
  near(at(10, 'sum'), (100 * through) / N, 0.3, 'drawn');
  for (const p of [0.1, 1, 10]) assert.ok(at(p, 'three') < at(p, 'sum') && at(p, 'sum') < at(p, 'tail') && at(p, 'tail') < at(p, 'none'), `${p} %`);
  assert.equal(labs.htpguard.option(run('htpguard', {}), {}, ui).yAxis.axisLabel.formatter(0.1), '0.1');
});
test('htpcounter: only the fixed word is worth something twice, and the window is where the real one is refused', () => {
  const at = (kind, missed, window) => run('htpcounter', { kind, missed, window }).num;
  for (const window of [1, 16, 60]) for (const missed of [0, 15, 16, 60]) {
    assert.deepEqual(at('fixed', missed, window), { own: true, again: true, open: 1 }); assert.deepEqual(at('ask', missed, window), { own: true, again: false, open: 1 });
    assert.deepEqual(at('count', missed, window), { own: missed < window, again: false, open: window }); // m < n = m + missed + 1 <= m + window
  }
});
test('nexusword: the example of the record is its word, five bits are guarded and each other one is believed or out of range', () => {
  assert.equal(run('nexusword', { warm: 21.5, wet: 45, bit: 0 }).out.raw, '5a90d7f2d');
  const off = Array.from({ length: 36 }, (_, i) => run('nexusword', { warm: 21.5, wet: 45, bit: i + 1 }).num);
  for (const i of [10, 25, 26, 27, 28]) assert.equal(off[i - 1].read, false, String(i));
  for (let i = 0; i < 12; i++) if (off[12 + i].read) near(off[12 + i].off, 2 ** (11 - i) / 10, 1e-9, `temperature bit ${i}`);
  for (let i = 0; i < 8; i++) if (off[28 + i].read) assert.equal(Math.abs(off[28 + i].wetter), 2 ** (7 - i));
  assert.equal(run('nexusword', { warm: -1, wet: 63, bit: 0 }).out.warm, '-1.0 °C');
  const { tooltip: { formatter }, series: [{ itemStyle: { color } }] } = labs.nexusword.option(run('nexusword', {}), {}, ui);
  assert.deepEqual([formatter([{ data: [3, 1] }]), formatter([{ data: [4, -1] }])], ['3: 1', '4: 0']); assert.deepEqual([0, 8, 30].map((dataIndex) => color({ dataIndex })), ['m', 'c', 'a']);
});
test('nexusair: with all words needed it is the channel of Abramson, and with three it is what drawn moments give', () => {
  const at = (devices, every, need) => run('nexusair', { devices, every, need }).num.read;
  near(at(30, 60, 12), 100 * Math.exp((-2 * 29 * 0.942) / 60), 1e-9, 'Abramson');
  let seed = 3; const draw = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const [L, rate] = [0.942, 29 / 60]; let [free, N] = [0, 1e5];
  for (let i = 0; i < N; i++) { const [a, b] = [-Math.log(draw()) / rate, -Math.log(draw()) / rate]; if (Math.max(0, L - a) + Math.max(0, L - b) <= L - 3 * 0.0785) free++; } // the last one before ends L after it began
  near(at(30, 60, 3), (100 * free) / N, 0.6, 'three of twelve'); near(at(30, 60, 3), 76, 0.5, 'the article');
  assert.match(run('nexusair', { devices: 100, every: 10, need: 12 }).out.wait, /1 h/);
});
test('nexusrange: free space is the formula of Friis, and both examples of the article come out', () => {
  const at = (s) => run('nexusrange', { power: 0, fall: 2, walls: 0, noise: 6, ...s }).num;
  const metre = 20 * Math.log10((4 * Math.PI) / (299.792458 / 433.92)); near(at({}).far, 10 ** ((-metre + 174 - 6 - 55.4) / 20), 40, 'more than 20 km');
  near(at({ fall: 2.8, walls: 20, noise: 15 }).far, 122, 1, 'about a hundred metres'); near(at({ walls: 10 }).spare, at({}).spare - 10, 1e-9, 'a wall is what it takes');
});
test('modeswave: half a sample late the halves know nothing at 2 MS/s, the row that fits best does, and 8 MS/s need neither luck', () => {
  const at = (rate, late, over) => run('modeswave', { rate, late, over }).num;
  assert.ok(at('2', 0.5, 24).halves > 250); assert.equal(at('2', 0.5, 24).best, 0); assert.equal(at('2', 0, 14).halves, 0); assert.equal(at('2', 0, 14).best, 0);
  for (const late of [0, 0.3, 0.5, 0.9]) assert.equal(at('8', late, 14).whole, 6, `late by ${late}`);
});
test('modesparity: the message is whole, each single bit is mended, and no two look like one', () => {
  const at = (hits, first, apart, mend) => run('modesparity', { hits, at: first, apart, mend }).num;
  assert.equal(at(0, 1, 1, '0').state, 'whole'); assert.equal(run('modesparity', {}).out.rest, '000000');
  for (let i = 1; i <= 60; i++) { assert.deepEqual([at(1, i, 1, '1').state, at(1, i, 1, '1').wrong], ['mended', 0]); assert.equal(at(1, i, 1, '0').state, 'lost'); for (let d = 1; d <= 10; d++) { assert.equal(at(2, i, d, '1').state, 'lost'); assert.deepEqual([at(2, i, d, '2').state, at(2, i, d, '2').wrong], ['mended', 0]); } }
  assert.deepEqual(['0', '1', '2'].map((mend) => at(0, 1, 1, mend).patterns), [1, 113, 6329]);
  const { tooltip: { formatter }, series: [{ itemStyle: { color } }] } = labs.modesparity.option(run('modesparity', { hits: 2, at: 5, apart: 1, mend: '0' }), {}, ui);
  assert.deepEqual([3, 4, 5, 6].map((dataIndex) => color({ dataIndex })), ['a', 'b', 'b', 'a']); assert.deepEqual([formatter([{ data: [3, 1] }]), formatter([{ data: [4, -1] }])], ['3: 1', '4: 0']);
  assert.equal(labs.modesparity.option(run('modesparity', { hits: 1, at: 5, apart: 1, mend: '1' }), {}, ui).series[0].itemStyle.color({ dataIndex: 4 }), 'c');
});
test('modesplace: a pair is read to within a step of 5 m wherever the zones agree, and refused where they do not', () => {
  const at = (lat, speed = 0, wait = 0.5) => run('modesplace', { lat, speed, wait }).num;
  let torn = 0; for (let k = 0; k <= 800; k++) { const { state, km } = at(k / 10); if (state === 'torn') torn++; else assert.ok(km <= 2.7, `${k / 10}°: ${km} m`); } assert.ok(torn <= 1);
  assert.equal(at(0.1).zones, 59); assert.equal(at(50.1).zones, 38); assert.equal(at(50.1, 450, 10.5).state, 'old'); assert.equal(at(49.4, 600, 10).state, 'torn');
});
test('guise: only the unknown lies on itself, the phase can be as wide and not alike, and wide bins hide the difference', () => {
  const at = (kind, baud, swing, size = '512') => run('guise', { kind, baud, swing, size }).num;
  assert.equal(at('fsk', 4, 9).off, 0); near(at('fsk', 4, 9).wide, 24, 1, 'the width');
  for (let baud = 1; baud <= 15; baud += 2) for (const kind of ['ook', 'psk']) assert.ok(at(kind, baud, 3).off > 5, `${kind} at ${baud}`);
  for (const [baud, swing] of [[3, 9], [5, 9], [4, 8], [4, 10]]) assert.ok(at('fsk', baud, swing).off > 2, `${baud} with ${swing}`);
  near(at('psk', 5, 3).wide / at('psk', 5, 3).theirs, 1, 0.05, 'as wide'); assert.ok(at('psk', 5, 3).off > 8); assert.ok(at('psk', 5, 3, '16').off < 3);
  // the two humps stand twice the swing apart, and only when the bits are slower than that is there a hollow
  const hollow = (baud, swing) => { const { own } = run('guise', { kind: 'fsk', baud, swing, size: '512' }); const level = (f) => Math.max(...own.filter(([x]) => Math.abs(Math.abs(x) - f) <= 1).map(([, v]) => v)); return level(swing) - level(0); };
  assert.ok(hollow(4, 9) > 10, 'h of 4.5'); assert.ok(hollow(12, 3) < 0, 'h of 0.5');
});
test('rhythm: a sender fills its column at its own period, half of it at half the period, and a wrong one leans out', () => {
  const at = (period, length = 4, missed = 0) => run('rhythm', { period, length, missed }).num;
  assert.equal(at(6.44).share, 1); assert.equal(at(9.16).share, 1); near(at(4.58).share, 0.55, 0.06, 'half the period'); near(at(6.44).chance, (at(6.44).seen * 0.4) / 240, 0.002, 'chance');
  for (const p of [6.42, 6.46]) { assert.ok(at(p).share < 0.7, `${p} s in four minutes`); assert.ok(at(p, 2).share >= 0.95, `${p} s in two`); }
  const full = []; for (let p = 4; p <= 12; p += 0.02) if (at(Number(p.toFixed(2))).share >= 0.9) full.push(Number(p.toFixed(2)));
  assert.deepEqual(full, [6.44, 9.16], 'no other period does it'); assert.ok(at(6.44, 10, 80).share > 5 * at(6.44, 10, 80).chance, 'with one burst in five');
  const [state, tried] = [{ period: 6.44, length: 4, missed: 0 }, run('rhythm', { period: 6.44, length: 4, missed: 0 })];
  assert.equal(labs.rhythm.option(tried, state, ui).tooltip.formatter([{ data: [1.7, 0.25] }, { data: [3, 2] }]), '1.7 s · 0.3 min<br>3.0 s · 2.0 min', 'a dot says its place in the period and its minute');
});
/** What a lab writes on its axis pointer: each value a reader may hover over is given with its unit. */
const tones = (id, values) => labs[id].option(run(id, {}), settings(labs[id], {}), ui).tooltip.formatter(values.map((value) => ({ seriesName: 'heard', value })));
const hover = (id, value, s = {}) => labs[id].option(run(id, s), settings(labs[id], s), ui).tooltip.valueFormatter(value);
test('sides: the two sums made sample by sample leave of a tone what the lab says, with 325 taps', () => {
  const { num } = run('sides', { edge: 300, tone: 1000 });
  assert.equal(num.taps, 325); near(num.late, 3.375, 1e-9, 'half the filter at 48 kS/s'); assert.ok(num.other < -66 && Math.abs(num.own) < 0.01);
  for (const [tone, db] of [[300, -68], [250, -40], [200, -28], [100, -14]]) near(run('sides', { edge: 300, tone }).num.other, db, 1, `${tone} Hz`);
  // the filter of the article, written out: a tone below the carrier, I minus the turned Q
  const [beta, mid] = [0.1102 * (66 - 8.7), 162]; const h = (n) => (n % 2 ? (2 / (Math.PI * n)) * (kit.bessel(beta * Math.sqrt(1 - (n / mid) ** 2)) / kit.bessel(beta)) : 0);
  for (const f of [100, 200, 900]) {
    const w = (2 * Math.PI * f) / 48000; let [own, other] = [0, 0];
    for (let n = 0; n < 480; n++) { let turned = 0; for (let k = -mid; k <= mid; k++) turned += h(k) * Math.sin(w * (n - k)); own += ((Math.cos(w * n) - turned) / 2) ** 2; other += ((Math.cos(w * n) + turned) / 2) ** 2; }
    const at = run('sides', { edge: 300, tone: f }).num; const [low, high] = [own, other].map((p) => 10 * Math.log10(p / 240)).sort((a, b) => a - b);
    near(at.other, low, 0.1, `other side, ${f} Hz`); near(at.own, high, 0.1, `own side, ${f} Hz`);
  }
  assert.equal(hover('sides', -12.4), '-12 dB');
});
test('held: the noise rises by 8.7 dB a second, and a voice fainter by so much waits so long', () => {
  const at = (s) => run('held', { time: 0.5, pause: 1, noise: 30, faint: 15, ...s }).num;
  const fall = (10 * Math.log10(Math.E)) / 0.5; near(fall, 8.7, 0.02, 'the article');
  // what is remembered falls towards what is heard: p(t) = x + (1 - x) e^(-t/T)
  const under = (x, t) => 10 * Math.log10(x / (x + (1 - x) * Math.exp(-t / 0.5)));
  for (const [pause, db] of [[1, -21], [2, -13], [3, -5]]) { near(at({ pause }).hiss, under(0.001, pause), 0.2, `${pause} s`); near(at({ pause }).hiss, db, 0.5, 'the article'); }
  near(at({ pause: 0, faint: 30 }).wait - at({ pause: 0, faint: 20 }).wait, 10 / fall, 0.05, 'ten decibels more take as long as they fall');
  near(at({ pause: 5 }).hiss, 0, 0.3, 'the noise is held as a voice is');
  near(at({ pause: 0, faint: 10 }).wait, 1.1, 0.05, 'ten fainter'); near(at({ pause: 0, faint: 20 }).wait, 2.3, 0.05, 'twenty'); assert.equal(at({ pause: 0, faint: 40, time: 3 }).wait, Infinity);
  assert.equal(run('held', { pause: 0, faint: 40, time: 3 }).out.wait, '> 4 s'); assert.equal(hover('held', -6.2), '-6 dB');
});
test('watts: with the same peak single sideband stands about nine decibels higher, and silence costs it nothing', () => {
  const at = (s) => run('watts', { carrier: 10, peak: 40, drive: 100, loss: 120, ...s }).num;
  near(at({}).ssb - at({}).am, 10 * Math.log10(4 * (6000 / 2800)), 1e-9, 'a peak of four carriers');
  near(at({}).am, 40 - 120 + 144 - 10 * Math.log10(6000), 1e-9, 'the equation'); near(at({ loss: 130 }).ssb, at({}).ssb - 10, 1e-9, 'the way');
  near(at({ drive: 100 }).amUsed, 15, 1e-9, 'half a carrier more'); near(at({ drive: 10 }).ssbUsed, 0.4, 1e-9, 'a hundredth');
  assert.equal(hover('watts', 3.14), '3.1 dB');
});
test('offset: every tone moves by the same number of hertz, so an octave is an octave only at the right dial', () => {
  const at = (off, pitch = 120) => run('offset', { pitch, off }).num;
  assert.equal(at(0).octave, 12); for (const [off, by] of [[20, 0.3], [50, 0.8], [100, 1.5], [200, 2.8]]) near(12 - at(off).octave, by, 0.3, `${off} Hz`);
  assert.deepEqual([at(120).beside, at(-240).beside, at(60).beside, at(130).beside], [0, 0, 60, 10]);
  assert.equal(at(-600, 100).lost, 4); // 300, 400, 500 and 600 Hz are at or under the carrier
  assert.equal(run('offset', { pitch: 120, off: -500 }).out.octave, '—'); assert.equal(tones('offset', [[420, 1]]), 'heard: 420 Hz');
  const [, heard] = labs.offset.option(run('offset', { pitch: 100, off: -400 }), {}, ui).series; assert.deepEqual(heard.data.slice(0, 3).map((d) => d.itemStyle.opacity), [0.25, 0.25, 1]);
});
test('mirror: a tone sent below the carrier is heard at the difference from the dial, on the side the receiver takes', () => {
  for (const side of ['usb', 'lsb']) for (const dial of [-3000, -1000, 0, 700]) {
    const want = [500, 1500, 2500].map((f) => { const sent = -f; const at = side === 'usb' ? sent - dial : dial - sent; return at > 0 && at <= 2800 ? at : null; });
    assert.deepEqual(run('mirror', { side, dial }).num.tones, want, `${side} at ${dial}`);
  }
  assert.deepEqual(run('mirror', { side: 'usb', dial: -3000 }).num.tones, [2500, 1500, 500], 'upside down'); assert.equal(tones('mirror', [[500, 1], [1500, 0.5]]), 'heard: 500 Hz<br>heard: 1500 Hz');
  const [, heard] = labs.mirror.option(run('mirror', { side: 'lsb', dial: -1000 }), {}, ui).series;
  assert.deepEqual(heard.data, [[500, 0.5], [1500, 0.25]], 'a tone that is not heard is not drawn, and not told');
});
test('skip: the wave drawn to the layer and back meets it at the angle the lab takes', () => {
  const at = (top, mhz, km) => run('skip', { top, mhz, km }).num;
  for (const km of [300, 1000, 3000]) { // the triangle of the middle of the earth, the sender and the turning point
    const [turn, half] = [6671, km / 2 / 6371]; const [x, y] = [6371 * Math.sin(half), 6371 * Math.cos(half)]; const path = Math.hypot(x, turn - y);
    near(at(6, '14.2', km).most, (6 * path) / (turn - y), 1e-6, `${km} km`);
  }
  assert.equal(at(6, '3.7', 500).skip, 0); assert.equal(at(10, '14.2', 650).skip, 650); assert.ok(at(8, '27.2', 500).skip === Infinity && at(8.5, '27.2', 500).skip < 3800);
  assert.equal(run('skip', { top: 5, mhz: '27.2', km: 500 }).out.skip, '—'); assert.equal(hover('skip', 7.04), '7.0 MHz');
});
test('tenth: the power of the lines that pass is what the wave itself keeps behind the filter', () => {
  const at = (s) => run('tenth', { swing: 2, scale: '2.5', width: 8, level: 0, ...s }).num;
  near(at({}).loud, -1.94, 0.01, 'four fifths'); near(at({ scale: '5' }).loud, -7.96, 0.01, 'two fifths');
  for (const [width, db] of [[10, -35], [8, -49], [6, -64]]) near(at({ width }).next, db, 1.5, `${width} kHz`);
  near(at({ level: 40 }).next - at({}).next, 40, 1e-9, 'as strong as it is'); assert.ok(at({ width: 6 }).kept > 99 && at({ swing: 5 }).kept < 90);
  const h = kit.lowpass(175, (4 + 1) / 80, 0.1102 * 61.3); const [N, mid] = [160, 87]; let [power, all] = [0, 0]; // two turns of the tone at 80 kS/s
  const wave = Array.from({ length: N + 175 }, (_, i) => 5 * Math.sin((2 * Math.PI * i) / 80));
  for (let n = 0; n < N; n++) { let [re, im] = [0, 0]; h.forEach((v, k) => { re += v * Math.cos(wave[n + k]); im += v * Math.sin(wave[n + k]); }); power += re * re + im * im; all += 1; }
  assert.equal(h.length, 2 * mid + 1); near(at({ swing: 5, width: 8 }).kept, (100 * power) / all, 0.5, 'a swing of 5 kHz'); assert.equal(hover('tenth', -35.2), '-35 dB');
});
test('whip: a quarter of the wave has 40 ohms by its rule, and the reach goes with the fourth root', () => {
  const at = (long, ground = 20) => run('whip', { long, ground }).num;
  near(at(2.75).sent, 40, 0.6, 'the whole whip'); near(at(0.3).sent, 40 * (Math.PI * 0.3 * 27.2 / 299.792458) ** 2, 0.02, 'a short one');
  near(at(2.75).part, 66, 2, 'two thirds'); assert.ok(at(0.3).part < 2); for (const m of [0.5, 1, 2]) { assert.ok(at(m, 5).part > at(m, 40).part); near(at(m).reach, 100 * (at(m).part / at(2.75).part) ** 0.25, 0.2, `${m} m`); }
  assert.equal(hover('whip', 12.4), '12 %');
});
test('rounds: a sender that speaks at moments drawn is seen as often as the lab says', () => {
  const at = (s) => run('rounds', { range: 40, rate: '2', look: 500, speaks: 1, every: 30, ...s }).num;
  assert.deepEqual([at({}).pass, at({ range: 7 }).pass], [25.5, 5.5]); near(at({}).hour, 21, 1.5, 'one in five'); assert.ok(at({ speaks: 10, every: 5 }).hour > 99); assert.equal(at({ range: 1 }).hour, 100 * (1 - (1 - 1.5 / 1800) ** (7200 / 1.5)));
  let seed = 11; const draw = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const [T, l, b, N] = [60, 0.5, 5, 2e5]; let seen = 0; for (let i = 0; i < N; i++) { const [one, two] = [draw() * T, draw() * T]; if ([one, two].some((from) => from < l || from + b > T)) seen++; } // the look is [0, l] of a time T
  near(at({ speaks: b, every: 1 }).once, (100 * seen) / N, 0.6, 'drawn'); assert.equal(hover('rounds', 20.6), '21 %');
});
test('shelf: Little\'s law and the channel of Abramson, against messages drawn one by one', () => {
  const at = (s) => run('shelf', { devices: 12, every: 60, long: 200, keep: '1000', age: 24, ...s }).num;
  near(at({}).lost, 7, 0.4, 'the guide'); near(at({ devices: 1 }).back, 1000 / 60, 1e-9, 'one device'); assert.equal(at({ devices: 1, every: 600 }).back, 24); assert.equal(at({ devices: 1, every: 600 }).held, 144);
  let seed = 5; const draw = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const [n, T, N] = [60, 60, 4e3]; let lost = 0; for (let i = 0; i < N; i++) { const mine = draw() * T; for (let k = 1; k < n; k++) { const d = Math.abs(mine - draw() * T); if (Math.min(d, T - d) < 0.2) { lost++; break; } } }
  near(at({ devices: n }).lost, (100 * lost) / N, 2.5, 'drawn'); assert.equal(hover('shelf', 12.6), '13');
});
test('the instant: at the right moment no neighbour is left, and the pulse is Nyquist\'s', () => {
  for (const roll of [10, 35, 50]) {
    const at = (late) => run('instant', { late, roll }).num;
    near(at(0).own, 1, 1e-12, 'the symbol whole');
    near(at(0).worst, 0, 1e-9, 'its neighbours nothing');
    for (let late = 5; late <= 50; late += 5) assert.ok(at(late).worst > at(late - 5).worst && at(late).own < at(late - 5).own, `${roll} % at ${late}`);
  }
  // the equation at a place where its denominator is zero, against its neighbourhood
  const curve = run('instant', { late: 0, roll: 50 }).curve;
  near(curve.find(([t]) => t === 1)[1], 0, 1e-9, 'a neighbour\'s moment');
  near(curve.find(([t]) => Math.abs(t - 1 / 3) < 1e-9)[1], (Math.sin(Math.PI / 3) / (Math.PI / 3)) * Math.cos(Math.PI / 6) / (1 - 1 / 9), 1e-9, 'the equation');
  const [ten, quarter] = [10, 25].map((late) => run('instant', { late, roll: 35 }).num.mean);
  near(ten, 0.13, 0.01, 'late by a tenth');
  near(quarter, 1 / 3, 0.01, 'late by a quarter');
});
test('the carrier loop: its gains are those of the equation, it settles on the carrier, and an eighth of a turn is no turn to eight places', () => {
  const { gains, held } = labs.turning;
  for (const b of [0.002, 0.01, 0.05]) {
    const [kp, ki] = gains(b);
    const q = b / (Math.SQRT1_2 + 1 / (4 * Math.SQRT1_2));
    near(ki / kp, q / Math.SQRT1_2, 1e-12, 'Ki over Kp is q over zeta');
    near(kp, 4 * Math.SQRT1_2 * q, 5 * q * q, 'a narrow loop');
  }
  // half the error of a table at the receiver's 64 turns of it (test/symbols.test.mjs holds it to the receiver itself)
  for (const m of [4, 8]) {
    let sum = 0;
    for (let k = 0; k < 64; k++) {
      const [a, q] = [Math.cos((2 * Math.PI * (k + 0.5)) / 64), Math.sin((2 * Math.PI * (k + 0.5)) / 64)];
      sum += Math.min(...Array.from({ length: m }, (_, i) => (a - Math.cos((2 * Math.PI * i) / m)) ** 2 + (q - Math.sin((2 * Math.PI * i) / m)) ** 2));
    }
    near(held(m), sum / 128, 1e-12, `${m} places`);
  }
  near(held(2), 0.35 / 2, 1e-12, 'two places');
  for (const m of ['2', '4', '8']) for (const off of [0, 20]) near(run('turning', { m, off, width: 25 }).num.carrier, off, 2, m);
  near(run('turning', { m: '8', off: 600 }).num.carrier, 0, 2, 'a false carrier');
  near(run('turning', { m: '4', off: 0, esn0: 20 }).num.evm, 0.1, 0.02, 'the error is that of the noise');
});
test('the shaking of the phase: the loop of the lab trembles by the root of its width over the strength', () => {
  const { gains } = labs.turning;
  for (const [b, db] of [[0.01, 10], [0.01, 16], [0.05, 16]]) {
    const [kp, ki] = gains(b);
    const noise = kit.gauss(4);
    const sd = Math.sqrt(10 ** (-db / 10) / 2);
    let [phase, step, sum] = [0, 0, 0];
    for (let k = 0; k < 200000; k++) {
      const e = Math.sin(-phase) + sd * noise();
      step += ki * e;
      phase += step + kp * e;
      sum += phase * phase;
    }
    near(Math.sqrt(sum / 200000) / Math.sqrt(b * 10 ** (-db / 10)), 1, 0.08, `${b} at ${db} dB`);
  }
});
test('the sector: Craig\'s integral agrees with the error function, with drawn noise, and with the figures of the paper', () => {
  const { wrong } = labs.sector;
  // Q by its own integral
  const q = (x) => { let s = 0; for (let i = 0; i < 4000; i++) { const u = x + (i + 0.5) / 400; s += Math.exp((-u * u) / 2) / 400; } return s / Math.sqrt(2 * Math.PI); };
  const root = (db) => Math.sqrt(2 * 10 ** (db / 10));
  for (const db of [2, 6, 9]) {
    near(wrong(2, db, 0) / q(root(db)), 1, 2e-3, 'two places, equation (3)');
    const one = q(root(db) * Math.SQRT1_2);
    near(wrong(4, db, 0) / (2 * one - one * one), 1, 2e-3, 'four are two times two');
    near(wrong(2, db, 40) / q(root(db) * Math.cos((40 * Math.PI) / 180)), 1, 2e-3, 'two places with a wrong phase');
  }
  for (const [m, db, error] of [[4, 14, 5], [8, 18, 0], [8, 18, 5]]) {
    const side = (e) => q(root(db) * Math.sin(Math.PI / m + (e * Math.PI) / 180));
    near(wrong(m, db, error) / (side(error) + side(-error)), 1, 0.01, 'equations (2) and (4)');
  }
  const { tooltip, yAxis, series } = labs.sector.option(run('sector', { m: '8', error: 5 }), { m: '8', error: '5', esn0: '16' }, ui);
  assert.match(tooltip.formatter(series.map((x) => ({ data: x.data[10], seriesName: x.name }))), /^5 dB<br>phase right: \d\.\de-\d<br>phase wrong: \d\.\de-\d$/);
  assert.equal(yAxis.axisLabel.formatter(-2), '10^-2');
  const g = kit.gauss(8);
  const sd = Math.sqrt(10 ** -1.2 / 2);
  let n = 0;
  for (let i = 0; i < 100000; i++) n += Math.abs(Math.atan2(sd * g(), 1 + sd * g()) + (5 * Math.PI) / 180) > Math.PI / 8;
  near(n / 100000 / wrong(8, 12, 5), 1, 0.05, 'drawn noise');
  const paper = readFileSync(new URL('../docs/papers/coherent-psk.md', import.meta.url), 'utf8');
  const strength = (m, p, error = 0) => { let [a, b] = [0, 40]; for (let i = 0; i < 40; i++) { const c = (a + b) / 2; if (wrong(m, c, error) > p) a = c; else b = c; } return a; };
  for (const e of [3, 5, 10]) assert.ok(paper.includes(`| ${e}° | ${[2, 4, 8].map((m) => `${(strength(m, 1e-6, e) - strength(m, 1e-6)).toFixed(1)} dB`).join(' | ')} |`), `${e}°: ${[2, 4, 8].map((m) => (strength(m, 1e-6, e) - strength(m, 1e-6)).toFixed(1))}`);
  const bit = (m) => { const k = Math.log2(m); return strength(m, 1e-5 * k) - 10 * Math.log10(k); };
  assert.deepEqual([2, 4, 8].map((m) => bit(m).toFixed(1)), ['9.6', '9.6', '13.0']);
  assert.equal((bit(8) - bit(4)).toFixed(1), '3.4');
  const more = strength(8, 3e-5) - strength(4, 2e-5); // at as many symbols a second: three bits in each and not two
  assert.ok(paper.includes(`needs ${more.toFixed(1)} dB more`), `${more}`);
  near(1 / (wrong(8, 16, 0) / 3), 4700, 50, 'the example');
  near(1 / (wrong(8, 16, 5) / 3), 800, 30, 'the example with a wrong phase');
  assert.ok(wrong(4, 16, 0) / 2 < 1e-9 && wrong(4, 16, 5) / 2 < 1e-8);
  near(20 * Math.log10(Math.sin(Math.PI / 4) / Math.sin(Math.PI / 8)), 5.3, 0.05, 'nearer to the edge');
});
test('the names of the places: the lab\'s and the paper\'s are the profiles\', and a Gray code costs one bit next door', () => {
  const { profiles } = JSON.parse(readFileSync(new URL('../server/profiles.json', import.meta.url), 'utf8')).registry;
  const paper = readFileSync(new URL('../docs/papers/coherent-psk.md', import.meta.url), 'utf8');
  const { LABELS } = labs.naming;
  const angles = {};
  for (const [name, id, column] of [['bpsk', 'bpsk', 0], ['qpsk', 'qpsk', 1], ['qam', 'qam-4', 2], ['psk', 'psk-8', 3]]) {
    const { table } = profiles.find((p) => p.id.endsWith(`.${id}`));
    const by = table.map(([i, q], label) => [(Math.round((Math.atan2(q, i) * 180) / Math.PI) + 360) % 360, label]).sort((a, b) => a[0] - b[0]);
    assert.deepEqual(LABELS[name], by.map(([, label]) => label), id);
    for (const [a, label] of by) (angles[a] = angles[a] || ['', '', '', ''])[column] = label.toString(2).padStart(Math.log2(table.length), '0');
    near(run('naming', { table: name, by: 1 }).num.mean, 1, 1e-12, `${id}: next door`);
  }
  for (const [a, cells] of Object.entries(angles)) assert.ok(paper.includes(`| ${a}° | ${cells.map((c) => c || ' ').join(' | ').replace(/  +/g, ' ')} |`.replace(/\| \|(?= \|)/g, '| |')) || paper.replace(/ /g, '').includes(`|${a}°|${cells.join('|')}|`), `${a}°`);
  for (let by = 2; by < 7; by++) near(run('naming', { table: 'psk', by }).num.mean, 2, 1e-12, 'farther');
  assert.equal(run('naming', { table: 'counted', by: 1 }).num.mean, 1.75);
  const half = run('naming', { table: 'qpsk', by: 2 });
  assert.equal(labs.naming.option(half, {}, ui).tooltip.formatter([{ data: [0, half.cost[0]] }]), '00 → 11: 2', 'under the pointer: the place, and the one it is read as');
  // round the circle the first two bits of 8-PSK change twice and the third four times
  assert.deepEqual([4, 2, 1].map((bit) => LABELS.psk.filter((l, i, all) => (l ^ all[(i + 1) % 8]) & bit).length), [2, 2, 4]);
  // read with the other's names, half of the symbols of QPSK are right and the others wrong in both bits
  const other = LABELS.qpsk.map((l, i) => (l ^ LABELS.qam[i]).toString(2).replace(/0/g, '').length);
  assert.deepEqual(other.sort(), [0, 0, 2, 2]);
});
test('the labs of steps and of turning tables: what a pointer tells, and the legend above the drawing on a phone', () => {
  const chart = (id, s, width = 700) => labs[id].option(run(id, s), settings(labs[id], s), { ...ui, width });
  const price = chart('steps', {});
  assert.match(price.tooltip.formatter([0, 1, 2].map((k) => ({ data: price.series[k].data[10], seriesName: 'abc'[k] }))), /^5 dB<br>a: \d\.\de-\d<br>b: \d\.\de-\d<br>c: \d\.\de-\d$/);
  assert.equal(price.yAxis.axisLabel.formatter(-2), '10^-2');
  assert.deepEqual(['steps', 'stumble'].map((id) => chart(id, {}, 390).grid.top > chart(id, {}).grid.top), [true, true]);
  assert.deepEqual([0, 8, 20].map((ebn0) => run('steps', { m: '4', ebn0 }).out.places.slice(0, 3)), ['1 :', '1 :', '< 1']);
  assert.match(run('steps', { m: '8', ebn0: 0, slip: 22 }).out.product, /^\d\d %$/);
  assert.equal(chart('passage', {}).tooltip.formatter([{ data: [0.6, 0.8] }]), '100 %');
  assert.equal(chart('untwist', {}).tooltip.formatter([{ data: [0, 1] }]), '90°');
});
test('the labs of grids and of rings: what a pointer tells, in which words a share is given, and where no answer is', () => {
  const chart = (id, s = {}) => labs[id].option(run(id, s), settings(labs[id], s), ui);
  for (const id of ['lattice', 'weakbit', 'rings']) {
    assert.equal(chart(id).tooltip.formatter([{ data: [12, -3], seriesName: 'x' }]), `${id === 'rings' ? '12.0' : '12 dB'}<br>x: 1.0e-3`);
    assert.equal(chart(id).yAxis.axisLabel.formatter(-3), '10^-3');
  }
  assert.equal(chart('resting').tooltip.valueFormatter(0.123), '0.12');
  assert.equal(chart('squeeze').tooltip.formatter([{ data: [0.6, 0.8] }]), '100 %');
  const words = (id, s) => Object.values(run(id, s).out).join(' ');
  for (const [id, strong, weak] of [['lattice', { esn0: 30 }, { table: 'qam-64', esn0: 10 }], ['weakbit', { esn0: 30 }, { n: '64', esn0: 10 }], ['rings', { esn0: 26, second: 2.5 }, { n: '32', esn0: 10 }]]) {
    assert.ok(words(id, strong).includes('< 1 : 10⁹'), id);
    assert.match(words(id, weak), /\d\d %/, id);
  }
  assert.deepEqual([{ n: '16' }, { n: '32' }].map((s) => chart('rings', s).series.length), [2, 3]);
  assert.deepEqual([['apsk-32', -20], ['apsk-32', 20], ['apsk-16', 20], ['qam-16', 1]].map(([table, turn]) => run('resting', { table, turn }).out.word), ['✓', '✓', '–', '✓']);
});
test('a task takes every answer that fits its question, and not only the one it was written with', () => {
  const answered = (id, task, s) => labs[id].tasks[task].done(run(id, s).num, settings(labs[id], s));
  for (const [id, task, yes, no] of [
    ['stumble', 0, [{ m: '2', kind: 'slip', at: 10 }, { m: '2', kind: 'slip', at: 2 }, { m: '8', kind: 'slip', at: 12, by: 3 }], [{ m: '2', kind: 'slip', at: 13 }, { kind: 'point', at: 24 }]], // 15 of 24 symbols lost, and 12
    ['stumble', 1, [{ m: '2', kind: 'point', at: 5 }, { m: '8', kind: 'point', at: 9, by: 2 }], [{ m: '2', kind: 'point', at: 24 }]],
    ['steps', 2, [9, 12, 22].map((slip) => ({ m: '8', ebn0: 16, slip })), [{ m: '8', ebn0: 16, slip: 8 }, { m: '8', ebn0: 16, slip: 0 }, { m: '4', ebn0: 16, slip: 22 }]],
    ['untwist', 0, [{ off: -300 }, { off: 900 }, { off: 300, side: 'mirror' }], [{ off: 0 }, { off: 600 }]],
    ['untwist', 1, [{ taken: 67.5, side: 'mirror' }], [{ taken: 67.5 }, { taken: 67.5, side: 'mirror', off: 600 }]], // 600 Hz leave two places and not three
    ['untwist', 2, [{ mode: 'bpsk', off: -1200 }], [{ mode: 'bpsk', off: 1200 }, { mode: 'bpsk', off: 1200, side: 'mirror' }]],
    ['rings', 0, [{ second: 2.5 }, { second: 2.4 }], [{ second: 3.15 }]],
    ['lattice', 0, [{ turn: 8, esn0: 18 }, { turn: -8, esn0: 18 }], [{ turn: 8, esn0: 18, level: 5 }, { turn: 0, esn0: 18 }]],
    ['rings', 2, [18, 22, 24].map((esn0) => ({ n: '32', second: 2.84, third: 1.86, esn0 })), [{ n: '32', second: 2.85, third: 1.86, esn0: 22 }, { n: '32', second: 2.84, third: 1.86, esn0: 17.5 }]]]) {
    for (const s of yes) assert.equal(answered(id, task, s), true, `${id} ${task}: ${JSON.stringify(s)}`);
    for (const s of no) assert.equal(answered(id, task, s), false, `${id} ${task}: ${JSON.stringify(s)}`);
  }
  // what a task holds still, it says
  for (const task of labs.lattice.tasks) assert.match(task.ask, /right (level|phase)|level right/);
  assert.ok(['steps', 'rings'].every((id) => labs[id].tasks.every((t) => !/2\.85/.test(t.ask))));
  // the radii a task names are marks of its sliders
  const marks = Object.fromEntries(labs.rings.controls.map((c) => [c.name, c]));
  for (const [name, v] of [['second', 2.84], ['third', 1.86]]) { const steps = (v - marks[name].min) / marks[name].step; assert.ok(labs.rings.tasks[2].ask.includes(String(v))); assert.ok(Math.abs(steps - Math.round(steps)) < 1e-9, `${name} ${v}`); }
  for (const [esn0, times] of [[18, 12], [22, 260]]) { assert.ok(labs.rings.tasks[2].why.includes(`${times} times at`)); const { inner, outer } = run('rings', { n: '32', second: 2.84, third: 1.86, esn0 }).num; near(inner / outer, times, times / 30, `${esn0} dB`); }
  near(5.27 / 2.84, 1.86, 0.005, 'the third ring over the second');
});
test('a lab made for a page of many is told so, and the page gets what it is made of', () => {
  const mode = { table: [[1000, 0], [-1000, 0]], steps: true, turn: 0.25 };
  const spec = labSpec('sequence', 'x', mode);
  assert.deepEqual([spec.props.given, spec.tasks.length], [mode, 2]);
  assert.equal(labSpec('sequence', 'x').props.given, undefined);
});
