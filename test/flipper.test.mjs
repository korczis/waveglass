// A Flipper Zero in the page (src/flipper/): its messages, its session, what may go on the air, and the
// pane. Run: node --test test/flipper.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../src/flipper/wire.js';
import '../src/flipper/link.js';
import '../src/flipper/air.js';
import '../src/gear/local.js';
import '../src/gear/face.js';
import '../src/flipper/view.js';
import './fake-flipper.js';
import { page } from './fake-dom.mjs';

const { WaveglassFlipperWire: W, WaveglassFlipperLink: open, WaveglassFlipperAir: Air, WaveglassDrivers: [Driver], WaveglassFace: Face, fakeFlipper } = globalThis;
const later = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });
const until = async (is, what) => { const end = Date.now() + 20_000; while (Date.now() < end) { if (is()) return; await later(3); } throw new Error(`never: ${what}`); };
async function linked(options = {}) {
  const device = fakeFlipper();
  await device.port.open({ baudRate: 230400 });
  return { device, link: await open(device.port, { wait: 60, ...options }) };
}

test('the model shows each press by its cursor in the first line, also after many', async () => {
  const seen = [];
  const { link } = await linked({ onFrame: (f) => seen.push(f) });
  await link.watch();
  await until(() => seen.length, 'a screen');
  const first = () => [...seen.at(-1).slice(0, 128)].findIndex((x) => x);
  for (let i = 0; i < 40; i++) { const was = first(); await link.press('right'); await later(1); assert.ok(first() >= 0 && first() !== was, `press ${i + 1}: from ${was} to ${first()}`); }
  await link.close();
});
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
  assert.ok(seen.length >= 2 && Face.lit(seen.at(-1)[0], W.WIDTH, 8, 0));
  await link.close();
  await device.port.close(); // which a port still held refuses
});
test('a button is let go also when the press failed half way, and presses do not mix', async () => {
  const { device, link } = await linked();
  const types = () => device.log.filter((l) => l.startsWith('key')).map((l) => l.slice(4));
  device.set({ keyFails: 2 }); // it takes the button down, and not the short press after it
  const [first, second] = await Promise.allSettled([link.press('ok'), link.press('back')]);
  assert.match(first.reason.message, /refused/);
  assert.equal(second.status, 'fulfilled', 'the next one is made');
  assert.deepEqual(types(), ['4 0', '4 1', '5 0', '5 2', '5 1']);
  device.set({ refuse: { [W.KIND.key]: 22 } });
  await assert.rejects(link.press('ok'), /refused/);
  await link.close();
});
test('a press is one unit in the line of the device: nothing of its owner\'s comes between down and up', async () => {
  for (const [what, act] of [['a file', (link) => link.read('/ext/subghz/gate.sub')], ['the receiver', (link) => link.listen(433920000, () => {})], ['goodbye', (link) => link.close()]]) {
    const { device, link } = await linked();
    device.log.length = 0;
    const first = link.press('ok').then(() => device.log.push('up again'));
    const second = act(link).then(() => device.log.push('the owner\'s'));
    await Promise.all([first, second]);
    assert.deepEqual(device.log.filter((l) => !l.startsWith('listen')), ['key 4 0', 'key 4 2', 'key 4 1', 'up again', 'the owner\'s'], what);
    if (what !== 'goodbye') await link.close();
  }
});
test('whether a press is still to be made is asked when the device is free for it, and one that is not leaves no trace', async () => {
  const { device, link } = await linked();
  device.log.length = 0;
  let good = true;
  const file = link.read('/ext/subghz/gate.sub');
  const asked = [];
  const press = link.press('ok', false, () => { asked.push(good); return good; });
  good = false;
  await file;
  assert.deepEqual([await press, asked, device.log], [false, [false], []]);
  assert.equal(await link.press('ok', false, () => true), true);
  assert.equal(await link.press('ok'), true);
  await link.close();
});
test('letting a button go is tried once more, and when that fails too it is said', async () => {
  const { device, link } = await linked();
  const types = () => device.log.splice(0).filter((l) => l.startsWith('key')).map((l) => l.slice(4));
  types();
  device.set({ keyFails: 3 }); // down, short, and then the up is refused
  await link.press('ok');
  assert.deepEqual(types(), ['4 0', '4 2', '4 1']);
  device.set({ keyFails: 1 });
  await assert.rejects(link.press('ok'), { status: 22 });
  assert.deepEqual(types(), [], 'a button whose down was refused is not down, and nothing more is asked of it');
  device.set({ keysTaken: 2 });
  await assert.rejects(link.press('ok'), /did not say that it let the button go/);
  device.set({ keysTaken: null });
  await link.press('back');
  assert.deepEqual(types(), ['4 0', '4 2', '5 0', '5 2', '5 1']);
  device.set({ silent: true });
  const silence = link.press('ok');
  setTimeout(() => device.set({ silent: false }), 30); // it says nothing to the down, which it may have taken all the same
  await assert.rejects(silence, /does not answer/);
  assert.deepEqual(types(), ['4 0', '4 1'], 'so the button is let go, and not pressed');
  await link.close();
});
test('whatever breaks while a button is down, it is let go: a picture that cannot be shown, and words that cannot be read', async () => {
  const errors = [];
  const { error } = console;
  console.error = (e) => errors.push(e.message);
  try {
    let bad = false;
    const { device, link } = await linked({ onFrame() { if (bad) throw new Error('no canvas'); } });
    const keys = () => device.log.filter((l) => l.startsWith('key')).map((l) => l.slice(4));
    await link.watch();
    bad = true;
    assert.equal(await link.press('ok'), true, 'the session goes on');
    assert.deepEqual([keys(), errors.length > 0], [['4 0', '4 2', '4 1'], true]);
    await link.close();
  } finally { console.error = error; }
  for (const [at, deaf] of [['4 0'], ['4 2'], ['4 2', true]]) {
    let over = null;
    const { device, link } = await linked({ wait: 2000, onGone: (e) => { over = e; } });
    const keys = () => device.log.filter((l) => l.startsWith('key')).map((l) => l.slice(4));
    device.set(at === '4 0' ? { silent: true } : { mumbles: 2 });
    const press = link.press('ok');
    press.catch(() => {});
    await until(() => keys().at(-1) === at, 'it is down');
    device.set({ silent: false, mumbles: null, deaf });
    device.say(Uint8Array.from([255, 255, 255, 1]));
    await assert.rejects(press, (e) => e.held === true && /did not say that it let the button go/.test(e.message));
    await until(() => over, 'the session is over');
    assert.match(over.message, /cannot read/);
    assert.equal(keys().at(-1), deaf ? at : '4 1', `after ${at} the button is let go before the port is`);
    if (!deaf) await device.port.close(); // which a port still held refuses
  }
});
test('an unplugged one says so, and holds nobody up for its button', async () => {
  const { device, link } = await linked({ wait: 2000 });
  device.set({ silent: true });
  const press = link.press('ok');
  setTimeout(() => device.unplug(), 10);
  await assert.rejects(press, (e) => !e.held && /unplugged/.test(e.message));
});
test('a press that comes when the session is over was never sent, so nothing is said to be down', async () => {
  let over = null;
  const { device, link } = await linked({ onGone: (e) => { over = e; } });
  device.log.length = 0;
  device.say(Uint8Array.from([255, 255, 255, 1]));
  await until(() => over, 'the session is over');
  await assert.rejects(link.press('ok'), (e) => !e.held && /cannot read/.test(e.message));
  assert.deepEqual(device.log, []);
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

/** The driver on a page, asked as src/gear/local.js asks it. */
function pane() {
  const dom = page();
  const device = fakeFlipper();
  globalThis.document = dom.document;
  let open = 'it';
  const fault = (e, id) => { if (id === open) dom.$('unit-state').textContent = e.message; };
  const face = Face({ $: dom.$, say: (t) => t, name: (id) => id, open: () => open, failed: fault });
  const driver = Driver.make({ face, fault, $: dom.$, say: (t, ...v) => t.replace(/\{(\d)\}/g, (_, i) => v[i - 1]), heard: (t) => t, danger: (el, on) => { el.bad = on; }, wait: 60 });
  const at = { link: null, said: '' };
  const connect = async (knobs = {}) => {
    device.set(knobs);
    try { at.link = await driver.open(device.port, { id: 'it', note: (t) => { at.said = t; }, gone: (why) => { at.link = null; at.said = why; } }); at.said = at.link.note; } catch (e) { at.link = null; at.said = driver.why(e); }
    return at.said;
  };
  const rows = () => dom.$('unit-files').kids.map((li) => li.kids[0]);
  return { ...dom, device, driver, face, look(id) { open = id; face.follow(); }, connect, disconnect: () => at.link.close(), said: () => at.said, linked: () => !!at.link, hidden: (id) => dom.$(id).classList.contains('hidden'),
    rows, choose: (name) => rows().find((b) => b.kids[0].textContent === name).fire('click') };
}
test('the pane: connect, see, press, choose, agree, send, disconnect', async () => {
  const p = pane();
  await p.connect();
  assert.equal(p.said(), 'Testing · firmware fake-1 · battery 87 %');
  assert.equal(p.hidden('unit-device'), false);
  await until(() => p.$('unit-screen').painted, 'a frame');
  assert.deepEqual([...p.$('unit-screen').painted.slice(0, 4)], [0, 0, 0, 255]);
  assert.deepEqual([...p.$('unit-screen').painted.slice(32, 36)], [255, 130, 0, 255]);
  const keys = () => p.device.log.filter((l) => /^key \d [23]/.test(l));
  p.button('up').fire('pointerdown', { timeStamp: 100 });
  p.button('up').fire('click', { timeStamp: 900 });
  p.button('ok').fire('click', { timeStamp: 5000 });
  p.$('unit-screen').fire('keydown', { key: 'ArrowLeft' });
  p.$('unit-screen').fire('keydown', { key: 'q' });
  await until(() => keys().length === 3, 'three keys');
  assert.deepEqual(keys(), ['key 0 3', 'key 4 2', 'key 3 2']);
  p.$('unit-large').fire('click');
  assert.equal(p.$('unit-stage').full, true);

  assert.deepEqual(p.rows().map((b) => b.kids[0].textContent), ['remote', 'gate.sub', 'roll.sub']);
  await p.choose('remote');
  await p.choose('bad.sub');
  assert.match(p.$('unit-air').textContent, /names no frequency/);
  await p.choose('Up a folder');
  await p.choose('roll.sub');
  assert.match(p.$('unit-air').textContent, /rolling/);
  assert.equal(p.$('btn-unit-send').disabled, true);
  await p.choose('gate.sub');
  assert.equal(p.$('unit-facts').textContent, '433.92 MHz · Ook650 · Princeton');
  assert.equal(p.$('btn-unit-send').disabled, false);
  p.$('btn-unit-send').fire('click');
  assert.equal(p.hidden('unit-agree'), false);
  assert.ok(!p.device.log.includes('on the air'), 'the first click sends nothing');
  p.$('unit-seconds').value = '10';
  const sent = p.$('btn-unit-now').fire('click');
  await until(() => p.device.log.includes('on the air'), 'on the air');
  await later(20);
  p.$('btn-unit-stop').fire('click');
  await sent;
  assert.equal(p.$('unit-air').textContent, 'sent');
  p.$('btn-unit-send').fire('click');
  p.device.set({ refuse: { [W.KIND.start]: 17 } });
  await p.$('btn-unit-now').fire('click');
  assert.match(p.$('unit-air').textContent, /an app is open/);

  await p.disconnect();
  assert.equal(p.device.log.at(-1), 'close');
  assert.equal(p.hidden('unit-device'), true);
  p.button('ok').fire('click'); // nobody is there to be pressed
  assert.equal(p.hidden('unit-card'), true);
});
test('two at once: each has its own connection, card, packets and words, and the controls are of the one looked at', async () => {
  const p = pane();
  const two = [fakeFlipper(), fakeFlipper()];
  const lost = [];
  const links = [];
  for (const [i, d] of two.entries()) {
    globalThis.flipperUid = ['number 1', ''][i]; // the second says its name only
    links.push(await p.driver.open(d.port, { id: `f${i}`, note() {}, gone: (why) => lost.push([i, why]) }));
  }
  delete globalThis.flipperUid;
  assert.deepEqual(links.map((l) => l.identity), ['number 1', null], 'each says which one it is, and a name that many of them have is none');
  const log = (i, what) => two[i].log.filter((l) => l.startsWith(what)).length;
  const said = () => p.$('unit-state').textContent;
  p.look('f0');
  p.button('ok').fire('click');
  await until(() => log(0, 'key'), 'the first one is pressed');
  assert.equal(log(1, 'key'), 0);
  two[0].set({ refuse: { [W.KIND.read]: 17 } });
  await p.choose('gate.sub');
  assert.match(said(), /an app is open/, 'why a recording cannot be read');
  two[0].set({ refuse: {} });
  p.$('unit-state').textContent = '';
  await p.choose('gate.sub');
  p.$('btn-unit-send').fire('click');
  assert.equal(p.hidden('unit-agree'), false);
  p.look('f1');
  assert.deepEqual([p.hidden('unit-send'), p.hidden('unit-agree'), p.$('unit-file').textContent], [true, true, ''], 'nothing of the other one is agreed to here');
  p.$('unit-mhz').value = '868.35';
  p.$('unit-mhz').fire('input');
  await p.$('btn-unit-listen').fire('click');
  assert.deepEqual([log(0, 'listen'), log(1, 'listen')], [0, 1]);
  two[1].hears('Princeton 24bit\r\nKey:0x005A5A5A\r\n');
  await until(() => p.$('unit-heard').kids.length === 1, 'the second one hears');
  p.look('f0');
  assert.deepEqual([p.$('unit-heard').kids.length, p.$('unit-ear').textContent, p.hidden('unit-device'), p.hidden('unit-agree')], [0, '', false, false]);
  p.$('unit-seconds').value = '1';
  p.$('unit-seconds').fire('input');
  const sent = p.$('btn-unit-now').fire('click');
  await until(() => two[0].log.includes('on the air'), 'the first one sends');
  p.look('f1');
  assert.equal(p.hidden('btn-unit-stop'), true, 'this one sends nothing');
  p.look('f0');
  p.$('btn-unit-stop').fire('click');
  await sent;
  assert.equal(log(1, 'on the air'), 0);
  // the first one goes: its own port closes, and the second works on
  await links[0].close();
  assert.deepEqual([two[0].log.at(-1), log(1, 'close')], ['close', 0]);
  p.look('f1');
  assert.deepEqual([p.hidden('unit-device'), p.$('unit-mhz').value, p.$('unit-heard').kids.length], [true, '868.35', 1]);
  await p.$('btn-unit-listen').fire('click');
  two[1].set({ refuse: { [W.KIND.key]: 17 } });
  p.button('ok').fire('click');
  await until(() => /an app is open/.test(said()), 'its own failure is said');
  two[1].unplug();
  await until(() => lost.length, 'the loss is told');
  assert.deepEqual(lost.map(([i]) => i), [1]);
  for (const id of ['btn-unit-listen', 'btn-unit-send', 'btn-unit-now', 'btn-unit-stop', 'unit-mhz']) p.$(id).fire(id === 'unit-mhz' ? 'input' : 'click'); // nobody is there
});
test('a press that is not to be made is not made by the pane either, and one that waits when it is disconnected neither', async () => {
  const p = pane();
  await p.connect();
  const keys = () => p.device.log.filter((l) => l.startsWith('key'));
  assert.equal(await p.face.press('it', 'ok', false, () => false), false);
  assert.deepEqual(keys(), []);
  const asked = [];
  const file = p.choose('gate.sub');
  const mine = p.face.press('it', 'up');
  const theirs = p.face.press('it', 'ok', false, () => { asked.push(1); return true; });
  const bye = p.disconnect();
  assert.deepEqual([await mine, await theirs], [false, false]);
  await Promise.allSettled([file, bye]);
  assert.deepEqual([keys(), asked], [[], [1]]);
});
test('it says why it cannot, and the next try works', async () => {
  const p = pane();
  assert.match(await p.connect({ held: 3 }), /USB port \(NetworkError\)/, 'three openings are tried');
  assert.equal(p.device.opens, 3);
  assert.match(await p.connect({ openError: 'SecurityError' }), /may not use serial ports/);
  assert.equal(p.device.opens, 4, 'a permission that is refused is final');
  assert.match(await p.connect({ openError: 'NotFoundError' }), /USB port \(NotFoundError\)/);
  p.device.set({ openError: '' });
  assert.match(await p.connect({ mute: 2 }), /close qFlipper, or plug it in again/);
  p.device.garbage(true);
  assert.match(await p.connect(), /cannot read/);
  p.device.garbage(false);
  assert.match(await p.connect({ refuse: { [W.KIND.info]: 4 } }), /busy/);
  assert.equal(p.device.log.at(-1), 'close', 'the port is free for the next try');
  assert.match(await p.connect({ refuse: {}, drop: W.KIND.power }), /unplugged/);
  p.device.plug();
  assert.match(await p.connect({ drop: 0, held: 1 }), /^Testing/, 'the second try is made by itself');
  await p.disconnect();
  await p.disconnect(); // over already: nothing happens
});
test('an open that fails is tried again only when that can help', async () => {
  const p = pane();
  const open = p.device.port.open;
  let opens = 0;
  let name = 'SecurityError';
  p.device.port.open = async (o) => { opens += 1; if (name) throw Object.assign(new Error('no'), { name }); return open(o); };
  assert.match(await p.connect(), /may not use serial ports/);
  name = 'InvalidStateError';
  assert.match(await p.connect(), /USB port \(InvalidStateError\)/);
  assert.equal(opens, 2, 'neither was tried twice');
  name = '';
  assert.match(await p.connect({ held: 2 }), /^Testing/);
  assert.equal(opens, 5);
  await p.disconnect();
});
test('without a card the screen and the buttons work, and no old recording is shown', async () => {
  const p = pane();
  await p.connect();
  await p.choose('gate.sub');
  await p.disconnect();
  assert.match(await p.connect({ refuse: { [W.KIND.list]: 5 } }), /^Testing/);
  assert.match(p.$('unit-path').textContent, /no card/);
  assert.deepEqual([p.rows().length, p.hidden('unit-send'), p.hidden('unit-device')], [0, true, false]);
  await p.disconnect();
  assert.match(await p.connect({ refuse: {}, drop: W.KIND.list }), /unplugged/);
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
test('one that is pulled out is let go of, whatever its port says', async () => {
  const p = pane();
  await p.connect();
  p.device.jam(); // a port that is gone refuses to close, once
  p.device.unplug();
  await until(() => !p.linked(), 'the loss is told');
  assert.match(p.said(), /unplugged/);
  assert.equal(p.hidden('unit-card'), true);
  p.device.plug();
  p.device.jam();
  assert.match(await p.connect({ mute: 1 }), /^Testing/);
  p.device.jam();
  await p.disconnect();
  await until(() => !p.device.port.readable || !p.device.port.readable.locked, 'the port is let go');
  assert.deepEqual([Driver.code, Driver.api, Driver.back], ['flipper', 'serial', true]);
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
  await p.connect();
  const ear = p.$('unit-ear');
  const rows = () => p.$('unit-heard').kids;
  const text = (li) => li.kids.map((k) => k.textContent).join('|');
  p.$('unit-mhz').value = '433.92';
  const toggle = () => p.$('btn-unit-listen').fire('click');
  await toggle();
  assert.equal(p.device.log.at(-1), 'listen 433920000');
  assert.match(ear.textContent, /^listening on/);
  assert.equal(p.hidden('unit-device'), true);
  p.device.hears(GATE);
  await until(() => rows().length === 1, 'a packet is shown');
  assert.match(text(rows()[0]), /^Princeton · 24 bit\|005A5A5A\|Yek/);
  p.device.hears(GATE);
  await until(() => /×2$/.test(text(rows()[0])), 'its repeat is counted');
  p.device.hears('Unknown thing\r\n');
  await until(() => rows().length === 2, 'the next one stands first');
  assert.match(text(rows()[0]), /^Unknown thing\|\d/);
  await toggle();
  assert.equal(p.hidden('unit-device'), false);
  assert.equal(ear.textContent, '');
  p.$('unit-mhz').value = '100';
  await toggle();
  assert.match(ear.textContent, /cannot listen on this frequency/);
  assert.equal(p.hidden('unit-device'), false);
  // disconnected, and unplugged, while it listens
  p.$('unit-mhz').value = '868.35';
  await toggle();
  await p.disconnect();
  await p.connect();
  await toggle();
  p.device.hears(GATE);
  p.device.unplug();
  await until(() => /unplugged/.test(p.said()), 'the loss is said');
  assert.equal(p.hidden('unit-listen'), true);
  p.device.plug();
  await p.connect();
  p.device.set({ drop: W.KIND.streamOff });
  await toggle();
  await until(() => /unplugged/.test(p.said()), 'the loss is told');
});
test('nothing is typed into a Flipper that listens', async () => {
  const { link, device } = await linked();
  const got = [];
  await link.listen(433920000, (x) => got.push(x));
  await assert.rejects(link.info(), /listening: stop that first/);
  await assert.rejects(link.press('ok'), (e) => !e.held && /listening: stop that first/.test(e.message));
  device.hears(GATE);
  await later();
  assert.equal(got.join(''), GATE);
  await link.session();
  assert.equal((await link.info()).hardware_name, 'Testing');
  await link.close();
});
