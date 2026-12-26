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
  await assert.rejects(asked, /unplugged/);
  await assert.rejects(link.info(), /unplugged/);
  assert.equal(lost.length, 1);
  await link.close();
  const noise = await linked();
  noise.device.unplug(new DOMException('The line is noise.', 'FramingError'));
  await later();
  await assert.rejects(noise.link.info(), /noise/, 'what is not a pulled cable is said as it is');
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
test('a cable pulled while waiting for the prompt ends the wait and releases both locks', async () => {
  const d = fakeFlipper();
  d.set({ silent: true });
  await d.port.open({ baudRate: 230400 });
  const opening = open(d.port, { wait: 1500 });
  await later();
  d.unplug();
  await assert.rejects(opening, /unplugged/);
  await d.port.close();
  const { device, link } = await linked();
  await link.listen(433920000, () => {});
  device.unplug();
  await later();
  await link.close();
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

function pane({ serial = true, opened } = {}) {
  const dom = page(['up', 'ok']);
  const device = fakeFlipper();
  const left = {};
  globalThis.document = dom.document;
  globalThis.addEventListener = (type, fn) => { left[type] = fn; };
  const status = View({ $: dom.$, say: (t, ...v) => t.replace(/\{(\d)\}/g, (_, i) => v[i - 1]),
    heard: (t) => t, danger: (el, on) => { el.bad = on; },
    menu: (action, tone) => { dom.$('btn-radio-flipper').tone = tone; },
    serial: serial ? device.serial : undefined, wait: 60, ...(opened ? { onOpen: opened } : {}) });
  const rows = () => dom.$('flipper-files').kids.map((li) => li.kids[0]);
  return { ...dom, device, status, leave: () => left.pagehide(), said: () => dom.$('flipper-state').textContent, hidden: (id) => dom.$(id).classList.contains('hidden'),
    rows, choose: (name) => rows().find((b) => b.kids[0].textContent === name).fire('click') };
}
test('the pane: connect, see, press, choose, agree, send, disconnect', async () => {
  const p = pane();
  const idle = { supported: true, busy: false, connected: false, listening: false };
  assert.deepEqual(p.status(), idle);
  const connecting = p.$('btn-flipper').fire('click');
  assert.deepEqual(p.status(), { ...idle, busy: true });
  await connecting;
  assert.deepEqual(p.status(), { ...idle, connected: true });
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
  assert.deepEqual(p.status(), idle);
  assert.equal(p.device.log.at(-1), 'close');
  assert.equal(p.hidden('flipper-device'), true);
  p.buttons[1].fire('click');
  p.leave();
});
test('the pane says why it cannot, and the next try works', async () => {
  const none = pane({ serial: false });
  assert.equal(none.status().supported, false);
  assert.match(none.said(), /no Web Serial/);
  for (const id of ['btn-flipper', 'btn-radio-flipper']) assert.equal(none.$(id).disabled, true);
  let opened = 0;
  const p = pane({ opened: () => { opened += 1; } });
  const connect = async (knobs) => { p.device.set(knobs); await p.$('btn-radio-flipper').fire('click'); return p.said(); };
  assert.match(await connect({ cancel: true }), /^no Flipper chosen/);
  assert.equal(p.$('flipper-state').bad, false, 'changing one\'s mind is no error');
  assert.equal(p.$('radio-flipper-state').textContent, p.said(), 'said in both places');
  assert.match(await connect({ cancel: false, forbidden: true }), /may not use serial ports/);
  assert.match(await connect({ forbidden: false, held: 3 }), /USB port \(NetworkError\)/);
  assert.match(await connect({ mute: 2 }), /close qFlipper, or plug it in again/);
  p.device.garbage(true);
  assert.match(await connect({}), /cannot read/);
  p.device.garbage(false);
  assert.match(await connect({ refuse: { [W.KIND.info]: 4 } }), /busy/);
  assert.equal(p.device.log.at(-1), 'close', 'the port is free for the next try');
  assert.match(await connect({ refuse: {}, drop: W.KIND.power }), /unplugged/);
  assert.equal(opened, 0);
  p.device.set({ drop: 0, held: 1 });
  p.device.plug();
  await until(() => /^Testing/.test(p.said()), 'replug after the first failed connection');
  assert.equal(opened, 1);
});
test('an open failure is bounded, can be cancelled and permits a fresh port choice', async () => {
  const p = pane();
  const click = (id) => p.$(id).fire('click');
  p.device.set({ known: true, openError: 'SecurityError' });
  await click('btn-flipper');
  assert.match(p.said(), /may not use serial ports/);
  assert.equal(p.device.opens, 1, 'a permissions failure is final');
  p.device.plug();
  assert.equal(p.$('btn-flipper').disabled, false);
  p.device.set({ openError: 'NotFoundError' });
  await click('btn-radio-flipper');
  assert.match(p.said(), /USB port \(NotFoundError\)/);
  assert.equal(p.$('flipper-state').bad, true);
  assert.equal(p.hidden('btn-flipper-pick'), false);
  assert.equal(p.hidden('btn-radio-flipper-pick'), false);
  p.device.set({ openError: '', cancel: true });
  await click('btn-flipper-pick');
  assert.match(p.said(), /no Flipper chosen/);
  p.device.plug();
  assert.equal(p.$('btn-flipper').disabled, false);
  p.device.set({ cancel: false, held: 2 });
  await click('btn-radio-flipper-pick');
  assert.match(p.said(), /^Testing/);
  assert.equal(p.device.opens, 5);
  assert.equal(p.hidden('btn-flipper-pick'), true);
  assert.equal(p.device.log.filter((line) => line.startsWith('asked')).length, 2);
  await click('btn-flipper');
});
test('a replug during retry is remembered, unrelated devices do not trigger recovery', async () => {
  const p = pane();
  p.device.set({ known: true, held: 3 });
  const first = p.$('btn-flipper').fire('click');
  await until(() => p.device.opens === 1, 'the port is still busy');
  p.device.plug({ getInfo: () => ({ usbVendorId: 1 }) });
  p.device.plug();
  await first;
  assert.match(p.said(), /^Testing/);
  assert.equal(p.device.opens, 4);
  p.device.unplug();
  await until(() => /unplugged/.test(p.said()), 'the cable was pulled');
  p.device.plug({ getInfo: () => ({ usbVendorId: 1 }) });
  await later();
  assert.equal(p.device.opens, 4);
});
test('a missing card leaves a live screen and never shows a previous recording', async () => {
  const p = pane();
  const click = () => p.$('btn-flipper').fire('click');
  await click();
  await p.choose('gate.sub');
  await click();
  p.device.set({ refuse: { [W.KIND.list]: 5 } });
  await click();
  assert.match(p.said(), /^Testing/);
  assert.match(p.$('flipper-path').textContent, /no card/);
  assert.equal(p.rows().length, 0);
  assert.equal(p.hidden('flipper-send'), true);
  assert.equal(p.hidden('flipper-device'), false);
  p.buttons[0].fire('click');
  await until(() => p.device.log.includes('key 0 1'), 'the buttons still work');
  await click();
  p.device.set({ refuse: {}, drop: W.KIND.list });
  await click();
  assert.match(p.said(), /unplugged/);
});
test('one that is allowed opens without a question, one click at a time, and comes back when it is plugged in again', async () => {
  const p = pane();
  p.device.set({ choosing: true });
  const first = p.$('btn-flipper').fire('click');
  await later();
  assert.match(p.said(), /^choose the Flipper/);
  assert.equal(p.$('btn-radio-flipper').disabled, true);
  await p.$('btn-radio-flipper').fire('click'); // changes nothing
  p.device.choose();
  await first;
  const asked = () => p.device.log.filter((l) => l.startsWith('asked')).length;
  assert.equal(asked(), 1);
  p.device.jam(); // a port that is gone refuses to close, once
  p.device.unplug();
  await until(() => /unplugged/.test(p.said()), 'the loss is said');
  assert.equal(p.hidden('flipper-card'), true);
  p.device.plug();
  await until(() => /^Testing/.test(p.said()), 'it is back');
  await p.$('btn-flipper').fire('click');
  assert.equal(p.said(), 'disconnected');
  p.device.plug();
  await later();
  assert.equal(p.said(), 'disconnected', 'ended by the reader, it stays so');
  p.device.set({ mute: 1 });
  p.device.jam();
  await p.$('btn-flipper').fire('click');
  assert.match(p.said(), /^Testing/);
  assert.equal(asked(), 1, 'never asked again');
  p.device.jam();
  await p.$('btn-flipper-forget').fire('click');
  assert.match(p.said(), /asks again/);
  assert.ok(p.device.log.includes('forget'));
  p.device.set({ choosing: false });
  await p.$('btn-flipper').fire('click');
  assert.equal(asked(), 2);
  await p.leave();
  assert.equal(p.device.port.readable, null);
});
test('several matching grants require a choice and a refused forget remains visible', async () => {
  const p = pane();
  const second = fakeFlipper();
  p.device.serial.getPorts = async () => [p.device.port, second.port];
  await p.$('btn-flipper').fire('click');
  assert.match(p.device.log[0], /^asked/);
  assert.equal(second.opens, 0);
  p.device.port.forget = async () => { throw new Error('forget failed'); };
  await p.$('btn-radio-flipper-forget').fire('click');
  assert.equal(p.said(), 'forget failed');
  assert.equal(p.$('radio-flipper-state').bad, true);
  assert.equal(p.device.port.readable, null);
  assert.equal(p.$('btn-flipper').disabled, false);
});

const GATE = 'Princeton 24bit\r\nKey:0x005A5A5A\r\nYek:0x005A5A5A\r\nSn:0x5A5A5 Btn:A (4b)\r\nTe:400us  GT:Te*30\r\n';
test('what the receiver prints is read as packets', () => {
  const { packets } = globalThis.WaveglassFlipperAir;
  assert.deepEqual(packets('...' + GATE), [{ name: 'Princeton', bits: 24, key: '005A5A5A', about: 'Yek:0x005A5A5A · Sn:0x5A5A5 Btn:A (4b) · Te:400us  GT:Te*30' }]);
  assert.equal(packets(GATE + GATE).length, 2);
  const keeloq = 'KeeLoq 64bit\r\nKey:0011223344556677\r\nMF:Testing';
  assert.deepEqual(packets(keeloq + keeloq).map((p) => [p.name, p.key, p.about]), Array(2).fill(['KeeLoq', '0011223344556677', 'MF:Testing']), 'one that ends no line');
  assert.deepEqual(packets('\x1b[0;32mSomething new\x1b[0m\r\nmore'), [{ name: 'Something new', bits: 0, key: '', about: 'more' }]);
  assert.deepEqual(packets('...\r\n'), []);
});
test('the pane listens on 433.92 MHz, counts a repeat, and has its screen back afterwards', async () => {
  const p = pane();
  await p.$('btn-flipper').fire('click');
  const ear = p.$('flipper-ear');
  const rows = () => p.$('flipper-heard').kids;
  const text = (li) => li.kids.map((k) => k.textContent).join('|');
  p.$('flipper-mhz').value = '433.92';
  const toggle = () => p.$('btn-flipper-listen').fire('click');
  await toggle();
  assert.equal(p.device.log.at(-1), 'listen 433920000');
  assert.equal(p.status().listening, true);
  assert.match(ear.textContent, /^listening on/);
  assert.equal(p.hidden('flipper-device'), true);
  p.device.hears(GATE);
  await until(() => rows().length === 1, 'a packet is shown');
  assert.match(text(rows()[0]), /^Princeton · 24 bit\|005A5A5A\|Yek/);
  p.device.hears(GATE);
  await until(() => /×2$/.test(text(rows()[0])), 'its repeat is counted');
  p.device.hears('Unknown thing\r\n');
  await until(() => rows().length === 2, 'the next one stands first');
  assert.match(text(rows()[0]), /^Unknown thing\|\d/);
  await toggle();
  assert.equal(p.hidden('flipper-device'), false);
  assert.equal(ear.textContent, '');
  p.$('flipper-mhz').value = '100';
  await toggle();
  assert.match(ear.textContent, /cannot listen on this frequency/);
  assert.equal(p.hidden('flipper-device'), false);
  // disconnected, and unplugged, while it listens
  p.$('flipper-mhz').value = '868.35';
  await toggle();
  await p.$('btn-flipper').fire('click');
  assert.equal(p.said(), 'disconnected');
  await p.$('btn-flipper').fire('click');
  await toggle();
  p.device.hears(GATE);
  p.device.unplug();
  await until(() => /unplugged/.test(p.said()), 'the loss is said');
  assert.equal(p.hidden('flipper-listen'), true);
  p.device.plug();
  await until(() => /^Testing/.test(p.said()), 'it is back');
  p.device.set({ drop: W.KIND.streamOff });
  await toggle();
  assert.match(p.said(), /unplugged/);
});
test('nothing is typed into a Flipper that listens', async () => {
  const { link, device } = await linked();
  const got = [];
  await link.listen(433920000, (x) => got.push(x));
  await assert.rejects(link.info(), /listening: stop that first/);
  device.hears(GATE);
  await later();
  assert.equal(got.join(''), GATE);
  await link.session();
  assert.equal((await link.info()).hardware_name, 'Testing');
  await link.close();
});
