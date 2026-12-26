// A Flipper Zero in the page (src/flipper/): its messages, its session, what may go on the air, and the
// pane. Run: node --test test/flipper.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/flipper/wire.js';
import '../src/flipper/link.js';
import '../src/flipper/air.js';
import '../src/flipper/view.js';
import './fake-flipper.js';
import { page } from './fake-dom.mjs';

const { WaveglassFlipperWire: W, WaveglassFlipperLink: open, WaveglassFlipperAir: Air, WaveglassFlipperView: View, fakeFlipper } = globalThis;
const later = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });
const until = async (is, what) => { for (let i = 0; i < 400; i++) { if (is()) return; await later(5); } throw new Error(`never: ${what}`); };
async function linked(options = {}) {
  const device = fakeFlipper();
  await device.port.open({ baudRate: 230400 });
  return { device, link: await open(device.port, { wait: 60, ...options }) };
}

test('a request has the bytes the firmware reads', () => {
  assert.deepEqual([...W.main(1, W.KIND.ping)], [4, 8, 1, 42, 0]);
  // PB.Main{ command_id: 300, storage_list_request: { path: "/ext" } }
  assert.deepEqual([...W.main(300, W.KIND.list, W.block(1, '/ext'))], [11, 8, 0xac, 2, 0x3a, 6, 10, 4, 47, 101, 120, 116]);
});
test('messages are read however they arrive, and a stream that lost its place is refused', () => {
  const push = W.framer();
  const bytes = W.main(7, W.KIND.infoIs, [...W.block(1, 'a'), ...W.block(2, 'b')]);
  assert.deepEqual(push(bytes.slice(0, 3)), []);
  const [m, ...rest] = push(Uint8Array.from([...bytes.slice(3), ...W.main(8, W.KIND.ping), 200]));
  assert.equal(m.id, 7);
  assert.equal(W.text(m.body, 2), 'b');
  assert.equal(W.text(m.body, 9), '', 'a field it does not carry');
  assert.equal(rest.length, 1);
  assert.throws(() => W.framer()(Uint8Array.from([255, 255, 255, 1])), /cannot read/, 'too long');
  for (const bad of [[13, 1, 2, 3, 4], [10, 9, 1], [128], [8]]) assert.throws(() => W.fields(Uint8Array.from(bad)), /cannot read/);
});
test('a pixel stands where the screen has it', () => {
  const f = new Uint8Array(1024);
  f[128 + 5] = 0b100;
  assert.equal(W.lit(f, 5, 10), true);
  assert.equal(W.lit(f, 5, 9), false);
});

test('a session: what the device is, its card, its screen, its keys, and the way out', async () => {
  const seen = [];
  const { device, link } = await linked({ onFrame: (f, o) => seen.push([f, o]) });
  assert.equal((await link.info()).hardware_name, 'Testing');
  assert.equal((await link.power()).charge_level, '87');
  assert.deepEqual((await link.list('/ext/subghz')).map((f) => f.name), ['remote', 'gate.sub', 'notes.txt', 'roll.sub']);
  assert.equal((await link.read('/ext/subghz/gate.sub')).length > 512, true, 'in more than one part');
  await link.watch();
  await link.press('ok');
  await link.press('back', true);
  assert.deepEqual(device.log.filter((l) => l.startsWith('key')), ['key 4 0', 'key 4 2', 'key 4 1', 'key 5 0', 'key 5 3', 'key 5 1']);
  assert.ok(seen.length >= 2 && W.lit(seen.at(-1)[0], 8, 0));
  await link.close();
  await device.port.close(); // which a port still held refuses
});
test('a refusal and a silence are told apart, and the next request is answered', async () => {
  const { device, link } = await linked();
  device.set({ refuse: { [W.KIND.list]: 7 } });
  await assert.rejects(link.list('/none'), { message: 'the file is not on the card', status: 7 });
  device.set({ refuse: { [W.KIND.list]: 99 } });
  await assert.rejects(link.list('/none'), /refused it/);
  device.set({ refuse: {}, silent: true });
  await assert.rejects(link.info(), /does not answer/);
  device.set({ silent: false });
  device.say(W.main(999, 4)); // an answer nobody waits for
  assert.equal((await link.power()).charge_level, '87');
});
test('a device that is unplugged ends what was asked, and says so once', async () => {
  const lost = [];
  const { device, link } = await linked({ onGone: (e) => lost.push(e.message) });
  device.set({ silent: true });
  const asked = link.info();
  await later();
  device.unplug();
  await assert.rejects(asked, /lost/);
  await assert.rejects(link.info(), /lost/);
  assert.equal(lost.length, 1);
  await link.close();
  const ends = await linked();
  await ends.link.watch();
  ends.device.end();
  await later();
  await assert.rejects(ends.link.info(), /unplugged/);
});
test('a port that says nothing is let go of', async () => {
  const device = fakeFlipper();
  device.set({ silent: true });
  await device.port.open({ baudRate: 230400 });
  await assert.rejects(open(device.port, { wait: 20 }), /close qFlipper/);
  await device.port.close();
});

test('a word is good for one send, of the file it was given for', async () => {
  const { device, link } = await linked();
  const air = Air(link, { timer: (fn) => setTimeout(fn) });
  device.set({ late: 2 });
  const old = air.agree('/a.sub');
  const word = air.agree('/b.sub');
  assert.equal(await air.send(old, 1), false);
  assert.equal(await air.send(word, 1), true);
  assert.equal(await air.send(word, 1), false);
  assert.deepEqual(device.log.slice(1), ['start Sub-GHz RPC', 'load /b.sub', 'on the air', 'off the air', 'exit']);
});
test('the key is let go and the app left, whatever fails', async () => {
  const { device, link } = await linked();
  const air = Air(link, { timer: (fn) => setTimeout(fn) });
  device.set({ refuse: { [W.KIND.press]: 22, [W.KIND.release]: 22 } });
  await assert.rejects(air.send(air.agree('/a.sub'), 1), /refused/);
  assert.equal(device.log.at(-1), 'exit');
  device.set({ refuse: {}, late: 50 });
  await assert.rejects(air.send(air.agree('/a.sub'), 1), /does not answer/);
  device.set({ late: 0, refuse: { [W.KIND.load]: 7, [W.KIND.exit]: 1 } });
  await assert.rejects(air.send(air.agree('/a.sub'), 1), /not on the card/);
});
test('Stop ends a send before its time', async () => {
  const { device, link } = await linked();
  const air = Air(link);
  air.stop(); // nothing on the air: nothing happens
  const sent = air.send(air.agree('/a.sub'), 10);
  await until(() => device.log.includes('on the air'), 'on the air');
  await later(20);
  air.stop();
  assert.equal(await sent, true);
  assert.equal(device.log.at(-1), 'exit');
});
test('what a file says of itself, and what is not sent', () => {
  const air = Air(null);
  const of = (t) => air.facts(new TextEncoder().encode(t));
  const good = of('Frequency: 868350000\nPreset: FuriHalSubGhzPreset2FSKDev238Async\nProtocol: RAW\n');
  assert.deepEqual(good, { mhz: 868.35, modulation: '2FSKDev238', protocol: 'RAW' });
  assert.equal(air.refusal(good), '');
  assert.match(air.refusal(of('hello')), /names no frequency/);
  assert.match(air.refusal(of('Frequency: 1000000\n')), /names no frequency/);
  for (const protocol of Air.ROLLING) assert.match(air.refusal({ mhz: 433.92, protocol }), /rolling/);
});

function pane({ serial = true } = {}) {
  const dom = page(['up', 'ok']);
  const device = fakeFlipper();
  const left = {};
  globalThis.document = dom.document;
  globalThis.addEventListener = (type, fn) => { left[type] = fn; };
  View({ $: dom.$, say: (t, ...v) => t.replace(/\{(\d)\}/g, (_, i) => v[i - 1]), heard: (t) => t, danger: (el, on) => { el.bad = on; }, serial: serial ? device.serial : undefined });
  const rows = () => dom.$('flipper-files').kids.map((li) => li.kids[0]);
  return { ...dom, device, leave: () => left.pagehide(), said: () => dom.$('flipper-state').textContent, hidden: (id) => dom.$(id).classList.contains('hidden'),
    rows, choose: (name) => rows().find((b) => b.kids[0].textContent === name).fire('click') };
}
test('the pane: connect, see, press, choose, agree, send, disconnect', async () => {
  const p = pane();
  await p.$('btn-flipper').fire('click');
  assert.equal(p.said(), 'Testing · firmware fake-1 · battery 87 %');
  assert.equal(p.hidden('flipper-device'), false);
  await until(() => p.$('flipper-screen').painted, 'a frame');
  assert.deepEqual([...p.$('flipper-screen').painted.slice(0, 4)], [0, 0, 0, 255]);
  assert.deepEqual([...p.$('flipper-screen').painted.slice(32, 36)], [255, 130, 0, 255]);
  const keys = () => p.device.log.filter((l) => /^key \d [23]/.test(l));
  p.buttons[0].fire('pointerdown', { timeStamp: 100 });
  p.buttons[0].fire('click', { timeStamp: 900 });
  p.buttons[1].fire('click', { timeStamp: 5000 });
  p.$('flipper-screen').fire('keydown', { key: 'ArrowLeft' });
  p.$('flipper-screen').fire('keydown', { key: 'q' });
  await until(() => keys().length === 3, 'three keys');
  assert.deepEqual(keys(), ['key 0 3', 'key 4 2', 'key 3 2']);
  p.$('flipper-large').fire('click');
  assert.equal(p.$('flipper-stage').full, true);

  assert.deepEqual(p.rows().map((b) => b.kids[0].textContent), ['remote', 'gate.sub', 'roll.sub']);
  await p.choose('remote');
  await p.choose('bad.sub');
  assert.match(p.$('flipper-air').textContent, /names no frequency/);
  await p.choose('Up a folder');
  await p.choose('roll.sub');
  assert.match(p.$('flipper-air').textContent, /rolling/);
  assert.equal(p.$('btn-flipper-send').disabled, true);
  await p.choose('gate.sub');
  assert.equal(p.$('flipper-facts').textContent, '433.92 MHz · Ook650 · Princeton');
  assert.equal(p.$('btn-flipper-send').disabled, false);
  p.$('btn-flipper-send').fire('click');
  assert.equal(p.hidden('flipper-agree'), false);
  assert.ok(!p.device.log.includes('on the air'), 'the first click sends nothing');
  p.$('flipper-seconds').value = '10';
  const sent = p.$('btn-flipper-now').fire('click');
  await until(() => p.device.log.includes('on the air'), 'on the air');
  await later(20);
  p.$('btn-flipper-stop').fire('click');
  await sent;
  assert.equal(p.$('flipper-air').textContent, 'sent');
  p.$('btn-flipper-send').fire('click');
  p.device.set({ refuse: { [W.KIND.start]: 17 } });
  await p.$('btn-flipper-now').fire('click');
  assert.match(p.$('flipper-air').textContent, /an app is open/);

  await p.$('btn-flipper').fire('click');
  assert.equal(p.said(), 'disconnected');
  assert.equal(p.device.log.at(-1), 'close');
  assert.equal(p.hidden('flipper-device'), true);
  p.buttons[1].fire('click');
  p.leave();
});
test('the pane says why it cannot: no Web Serial, no choice, no answer, unplugged', async () => {
  const none = pane({ serial: false });
  assert.match(none.said(), /no Web Serial/);
  assert.equal(none.$('btn-flipper').disabled, true);
  const p = pane();
  p.device.set({ cancel: true });
  await p.$('btn-flipper').fire('click');
  assert.match(p.said(), /No port selected/);
  p.device.set({ cancel: false });
  p.device.garbage(true);
  await p.$('btn-flipper').fire('click');
  assert.match(p.said(), /cannot read/);
  p.device.garbage(false);
  p.device.set({ refuse: { [W.KIND.info]: 4 } });
  await p.$('btn-flipper').fire('click');
  assert.match(p.said(), /busy/);
  assert.equal(p.device.log.at(-1), 'close', 'the port is free for the next try');
  p.device.set({ refuse: {}, drop: W.KIND.power });
  await p.$('btn-flipper').fire('click');
  assert.match(p.said(), /lost/);
  p.device.set({ drop: 0 });
  await p.$('btn-flipper').fire('click');
  p.device.jam();
  p.device.unplug();
  await until(() => /lost/.test(p.said()), 'the loss is said');
  assert.equal(p.hidden('flipper-card'), true);
  const q = pane();
  await q.$('btn-flipper').fire('click');
  q.leave();
  await until(() => !q.device.port.readable.locked, 'the port is let go');
});
