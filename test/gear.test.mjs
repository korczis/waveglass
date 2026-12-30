// The devices of the page (src/gear/): what the store allows, how a setting is held, the picture every
// surface reads, and the devices on this computer. The random runs print their seed; GEAR_SEED=<n>
// repeats one. Run: node --test test/gear.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const page = {};
globalThis.document = { addEventListener: (type, fn) => { page[type] = fn; } };
await import('../src/gear/state.js');
await import('../src/gear/params.js');
await import('../src/gear/page.js');
delete globalThis.document;
await import('../src/gear/local.js');

const { WaveglassGear: G, WaveglassParams: P, WaveglassDevicesPage: D, WaveglassLocal: Local } = globalThis;
const SEED = Number(process.env.GEAR_SEED) || 1 + (Date.now() % 1e9);
console.log(`gear: seed ${SEED}`);
function dice(seed) {
  let s = (seed % 2147483646) + 1;
  const roll = (n) => { s = (s * 48271) % 2147483647; return s % n; };
  return { roll, pick: (l) => l[roll(l.length)] };
}
const IDS = ['a:1', 'a:2', 'b:1'];
const BAND = [G.SPECTRUM];
/** Any event, allowed or not, about devices known and unknown. */
function event({ roll, pick }) {
  const id = pick(IDS);
  const type = pick(['seen', 'seen', ...Object.keys(G.MOVES), ...Object.keys(G.MOVES), 'show', 'show', 'inspect', 'met', 'named', 'described', 'tick', 'pause']);
  if (type === 'seen') { const way = pick(['a', 'b']); return { type, way, devices: IDS.filter((i) => i[0] === way && roll(3)).map((i) => ({ id: i, name: i, reach: roll(4) > 0, ...(roll(3) && { can: pick([BAND, []]) }) })) }; }
  return { type, id, way: id[0], name: id, title: pick(['', 'T']), on: roll(2) === 1, why: pick(['', 'w']), note: pick(['', 'n']), params: [], ...(roll(2) && { can: pick([BAND, []]) }) };
}
/** The shortest prefix-free run that still breaks `holds`, by leaving events out one at a time. */
function shrunk(events, holds) {
  let least = events;
  for (let i = 0; i < least.length;) { const less = least.filter((_, k) => k !== i); if (holds(less)) i += 1; else least = less; }
  return least;
}
function always(runs, length, holds) {
  for (let r = 0; r < runs; r++) {
    const d = dice(SEED + r);
    const events = Array.from({ length }, () => event(d));
    if (!holds(events)) assert.fail(`GEAR_SEED=${SEED + r} breaks it: ${JSON.stringify(shrunk(events, holds))}`);
  }
}

test('whatever happens: one device at most is the page\'s, it is known, connected and gives a band', () => {
  always(400, 60, (events) => {
    let s = G.START;
    return events.every((e) => {
      s = G.next(s, e);
      const at = s.current && G.find(s, s.current);
      return (s.current === null || (at && at.phase !== 'idle' && at.can.includes(G.SPECTRUM))) && s.devices.filter((x) => G.look(s, x).inUse).length <= 1
        && (s.inspected === null || G.find(s, s.inspected)?.phase !== 'idle') && new Set(s.devices.map((x) => x.id)).size === s.devices.length;
    });
  });
});
test('an event that is not allowed changes nothing, not even the state object', () => {
  always(200, 60, (events) => {
    let s = G.START;
    return events.every((e) => {
      const was = s; const d = G.find(s, e.id);
      s = G.next(s, e);
      return !(e.type in G.MOVES) || (d && G.MOVES[e.type].from.includes(d.phase)) || s === was;
    });
  });
});
test('nothing connects for ever: left alone, every attempt has failed after its time', () => {
  always(200, 40, (events) => {
    let s = events.reduce(G.next, G.START);
    for (let i = 0; i < G.LIMIT; i++) s = G.next(s, { type: 'tick' });
    return s.devices.every((d) => d.phase !== 'opening');
  });
});
test('every surface tells one story: the top bar, the row, the switch and the pane', () => {
  always(200, 50, (events) => {
    const m = D.make();
    m.said((w) => w);
    for (const way of ['a', 'b']) m.way(way, { choose() {} });
    return events.every((e) => {
      m.gear.send(e);
      const p = m.picture();
      const rows = p.groups.flatMap((x) => x.devices);
      const s = m.gear.get();
      const alike = (x) => !x.id || JSON.stringify(rows.find((r) => r.id === x.id)) === JSON.stringify(Object.fromEntries(Object.entries(x).filter(([k]) => k !== 'state')));
      return rows.length === s.devices.length && alike(p.now) && alike(p.open) && p.held.every(alike)
        && rows.filter((r) => r.pressed === 'true').length === (s.current ? 1 : 0) && (p.now.id || null) === s.current;
    });
  });
});
test('the shrinker leaves only what matters', () => {
  assert.deepEqual(shrunk([1, 2, 3, 4], (l) => !l.includes(3)), [3]);
  assert.throws(() => always(1, 5, () => false), /GEAR_SEED=\d+ breaks it: \[\]/);
});
test('an unknown event is a mistake of the page, and is said', () => assert.throws(() => G.next(G.START, { type: 'sneeze' }), /no such event: sneeze/));
test('a watcher hears each change until it stops', () => {
  const store = G.create();
  const heard = [];
  const stop = store.on((s, e) => heard.push(e.on));
  assert.deepEqual([store.send({ type: 'pause', on: true }), store.send({ type: 'pause', on: true })], [true, false]);
  stop();
  store.send({ type: 'pause', on: false });
  assert.deepEqual(heard, [true]);
});
test('what is met before it is found is one device, once it is', () => {
  let s = G.next(G.START, { type: 'met', id: 'a:1', way: 'a', name: 'far' });
  assert.equal(G.next(s, { type: 'met', id: 'a:1', way: 'a', name: 'x' }), s);
  s = G.next(s, { type: 'seen', way: 'a', devices: [{ id: 'a:1', name: 'Far', can: BAND }] });
  assert.deepEqual(s.devices.map((d) => [d.name, d.listed]), [['Far', true]]);
});

const RANGE = { key: 'gain', name: 'Gain', kind: 'range', min: 0, max: 10, step: 0.5, powers: false };
test('any valid setting holds a value of its own, and holding it again changes nothing', () => {
  for (let r = 0; r < 3000; r++) {
    const { roll, pick } = dice(SEED + r);
    const step = pick([1, 2, 7, 0.5, 0.1, 0.25, 100]);
    const min = roll(200) - 100;
    const d = pick([{ ...RANGE, step, min, max: min + step * (1 + roll(50)) + roll(2) * step * 0.4 },
      { key: 'k', name: 'n', kind: 'switch' }, { key: 'k', name: 'n', kind: 'choice', options: [{ value: 'a', name: 'A', also: ['3'] }, { value: 2, name: 'B' }] },
      { key: 'k', name: 'n', kind: 'number', min, scale: 1e6 }, { key: 'k', name: 'n', kind: 'many', options: [{ value: 'a', name: 'A' }, { value: 'b', name: 'B' }] }]);
    d.max = d.max && Number(d.max.toFixed(3));
    assert.equal(P.wrong(d), '', `GEAR_SEED=${SEED + r}`);
    const v = P.fit(d, pick([roll(400) - 200, roll(1000) / 7, NaN, Infinity, '3', true, 'a', undefined, ['b', 'x', 'a']]));
    const why = `GEAR_SEED=${SEED + r}: ${JSON.stringify(d)} holds ${v}`;
    assert.deepEqual(P.fit(d, v), v, why);
    if (d.kind === 'range') { const k = (v - d.min) / d.step; assert.ok(v >= d.min && v <= d.max && Math.abs(k - Math.round(k)) < 1e-6, why); }
  }
});
test('a wrong descriptor is refused and named, and takes no other with it', () => {
  const bad = [null, { ...RANGE, key: '<b>' }, { ...RANGE, name: ' ' }, { ...RANGE, kind: 'dial' }, { ...RANGE, guest: 'yes' }, { ...RANGE, advanced: 1 }, { ...RANGE, min: 11 }, { ...RANGE, step: 0 }, { ...RANGE, step: 1e-9 },
    { ...RANGE, max: '9' }, { ...RANGE, default: 0.3 }, { ...RANGE, confirm: 'sure?' }, { key: 'a', name: 'a', kind: 'action', confirm: '' }, { key: 'a', name: 'a', kind: 'action', confirm: 1 }, { key: 's', name: 's', kind: 'switch', default: 1 },
    ...[undefined, [], [null], [{ value: 1, name: '' }], [{ value: {}, name: 'x' }], [{ value: 1, name: 'x' }, { value: '1', name: 'y' }]].map((options) => ({ key: 'c', name: 'c', kind: 'choice', options })),
    { key: 'c', name: 'c', kind: 'choice', options: [{ value: 1, name: 'x' }], default: 2 }];
  bad.push({ key: 't', name: 't', kind: 'text', default: 3 }, { key: 'm', name: 'm', kind: 'many', options: [] },
    ...[{ min: 'x' }, { scale: 0 }, { max: NaN }, { min: 3, max: 2 }, { min: 3, default: 2 }, { max: 3, default: 4 }].map((x) => ({ key: 'n', name: 'n', kind: 'number', ...x })));
  for (const d of [{ key: 't', name: 't', kind: 'text' }, { key: 't', name: 't', kind: 'text', default: 'x' }]) assert.equal(P.wrong(d), '');
  assert.deepEqual([P.fit({ kind: 'text' }, ' a '), P.fit({ kind: 'text' }), P.initial({ kind: 'switch', default: true, powers: true })], ['a', '', false]);
  assert.equal(P.of({ switches: [{ id: 'lnb', label: 'LNB', default: true, powers_antenna: true }] }).params[0].default, false, 'a voltage on the antenna is nobody\'s default');
  for (const d of bad) assert.notEqual(P.wrong(d), '', JSON.stringify(d));
  for (const d of [{ key: 'a', name: 'a', kind: 'action', confirm: 'Sure?' }, { ...RANGE, default: 2.5 }, { key: 'c', name: 'c', kind: 'choice', options: [{ value: 1, name: 'x' }], default: 1 }]) assert.equal(P.wrong(d), '');
  const { params, refused } = P.of({ params: [RANGE, { ...RANGE }, bad[1]] });
  assert.deepEqual(params.map((d) => d.key), ['gain']);
  assert.deepEqual(refused, ['gain: described twice', 'key: <b>']);
});
test('a described setting powers the antenna unless it says that it does not, and only a switch may', () => {
  const sw = { key: 'feed', name: 'Feed', kind: 'switch', default: true };
  for (const [powers, does] of [[undefined, true], [true, true], ['no', true], [0, true], [null, true], [false, false]]) {
    const { params: [d], refused } = P.of({ params: [{ ...sw, powers }] });
    assert.deepEqual([d.powers, P.initial(d), refused], [does, !does, []], `${powers}`);
  }
  const others = [{ kind: 'range', min: 0, max: 12, step: 1 }, { kind: 'number' }, { kind: 'choice', options: [{ value: 'a', name: 'A' }] }, { kind: 'many', options: [{ value: 'a', name: 'A' }] }, { kind: 'action' }, { kind: 'text' }];
  for (const its of others) {
    for (const powers of [undefined, true]) assert.deepEqual(P.of({ params: [{ key: 'feed', name: 'Feed', ...its, powers }] }), { params: [], refused: ['feed: only a switch may put a voltage on the antenna; say powers: false where it does not'] }, its.kind);
    assert.equal(P.of({ params: [{ key: 'feed', name: 'Feed', ...its, powers: false }] }).params.length, 1, its.kind);
  }
});
test('a number is written in its own unit, a comma counts as a point, and what is no number is kept as it was written', () => {
  const mhz = { kind: 'number', scale: 1e6 };
  assert.deepEqual(['99.1', ' 99,1 ', '', ' ', 'far', '1e3'].map((t) => P.typed(mhz, t)), [99100000, 99100000, undefined, undefined, 'far', 1e9]);
  assert.deepEqual([P.written(mhz, 99100000), P.written(mhz, 'far'), P.written(mhz, undefined), P.written({ kind: 'number' }, 500), P.typed({ kind: 'number' }, '500')], ['99.1', 'far', '', '500', 500]);
  assert.equal(P.fit({ kind: 'choice', options: [{ value: 1, name: 'x' }, { value: 2, name: 'y', also: ['older'] }] }, 'older'), 2);
  assert.equal(P.fit({ kind: 'many', options: [{ value: 'a', name: 'A' }] }, undefined), undefined);
});
test('a setting works only while all it needs, however far back, is met', () => {
  for (let r = 0; r < 2000; r++) {
    const { roll, pick } = dice(SEED + r);
    const list = Array.from({ length: 1 + roll(8) }, (_, i) => ({ key: `k${i}`, name: 'n', powers: false, ...pick([{ kind: 'switch' }, { kind: 'choice', options: [{ value: 'a', name: 'A' }, { value: 2, name: 'B' }] }]),
      ...(roll(3) && { needs: { key: `k${roll(9)}`, is: pick([[true], [false], ['a'], [2], ['a', 2], [true, false]]) } }) }));
    const { params, refused } = P.of({ params: list });
    const why = `GEAR_SEED=${SEED + r}: ${JSON.stringify(list)}`;
    assert.equal(params.length + refused.length, list.length, why);
    const held = new Map(params.map((d) => [d.key, d.kind === 'switch' ? roll(2) === 1 : pick(['a', 2])]));
    const works = P.allowed(params, (d) => held.get(d.key));
    const chain = (d) => { for (let at = d, n = 0; at.needs; n++) { assert.ok(n < params.length, `${why} waits for itself`); const on = params.find((x) => x.key === at.needs.key); assert.ok(on, why); if (!at.needs.is.includes(held.get(on.key))) return false; at = on; } return true; };
    for (const d of params) assert.equal(works.has(d.key), chain(d), `${why} ${d.key}`);
  }
  const sw = { key: 's', name: 's', kind: 'switch', powers: false };
  for (const needs of [null, {}, { key: 's' }, { key: 's', is: [] }, { key: 's', is: ['on'] }, { key: 'gain', is: [true] }, { key: 'later', is: [true] }, { key: 'x', is: [true] }]) {
    assert.match(P.of({ params: [sw, RANGE, { ...sw, key: 'x', needs }, { ...sw, key: 'later' }] }).refused.join(), /^x: needs/, JSON.stringify(needs));
  }
});
test('a radio\'s stages, switches and own settings are told and read each in its place', () => {
  const { params } = P.of({ gains: [{ id: 'lna', label: 'LNA', min: 0, max: 40, step: 8, default: 16 }], switches: [{ id: 'amp', label: 'Amp', default: false }, { id: 'led', label: 'LED', guest: true }], params: [RANGE] });
  assert.deepEqual(params.map((d) => [d.key, d.via, d.guest]), [['lna', 'gains', true], ['amp', 'switches', false], ['led', 'switches', true], ['gain', 'settings', undefined]]);
  const [lna, amp, , gain] = params;
  assert.deepEqual(P.update([[lna, 8], [amp, true], [gain, 3]]), { gains: { lna: 8 }, switches: { amp: true }, settings: { gain: 3 } });
  assert.deepEqual([P.held(lna, { lna: 24 }), P.held(lna, { gains: { lna: 8 } }), P.held(gain, {}), P.initial(lna), P.initial(amp)], [24, 8, undefined, 16, false]);
  assert.deepEqual(P.of({}), { params: [], refused: [] });
});

test('Alpine reads one store, and a press reaches the source it is of', () => {
  const stores = {};
  globalThis.Alpine = { store: (n, v) => { if (v) stores[n] = v; return stores[n]; } };
  page['alpine:init']();
  assert.equal(stores.gear.now.word, 'no device');
  const m = D.make();
  m.attach(globalThis.Alpine);
  m.said((w) => w.toUpperCase(), { far: 'Far' });
  const done = [];
  const built = m.way('built', { title: 'Built in', choose: (k) => done.push(`built ${k}`) });
  const far = m.way('far', { list: 'far-rows', choose: (k) => done.push(`far ${k}`), acts: () => [{ act: 'leave', label: 'Leave', run: (k) => done.push(`leave ${k}`) }] });
  built([{ id: 'sim', name: 'Sim', kind: 'radio', transport: 'page', about: 'made up' }]);
  far([{ id: 'x', name: 'Handheld', kind: 'device', transport: 'room', here: true, about: 'shared', may: ['screen'] }, { id: 'y', name: 'Roof', kind: 'radio', transport: 'webrtc', here: false }]);
  const s = stores.gear;
  assert.deepEqual(s.groups.map((g) => [g.title, g.list, g.devices.map((d) => [d.name, d.word, d.pressed])]),
    [['Far', 'far-rows', [['Handheld', 'AVAILABLE', null], ['Roof', 'AWAY', 'false']]], ['Built in', 'built-list', [['Sim', 'AVAILABLE', 'false']]]], 'far away first, built in last');
  assert.deepEqual(s.groups[0].devices[0].attrs, { 'data-far': 'x' });
  s.choose('far:x'); s.act('far:x', 'leave'); s.choose('built:sim');
  assert.deepEqual(done, ['far x', 'leave x', 'built sim']);
  for (const e of [{ type: 'open', id: 'built:sim' }, { type: 'show', id: 'built:sim' }, { type: 'opened', id: 'built:sim', note: 'live' }]) m.gear.send(e);
  assert.deepEqual([s.now.name, s.now.state, s.now.word, s.can('screen')], ['Sim', 'live', 'IN USE', false]);
  m.gear.send({ type: 'pause', on: true });
  assert.equal(s.now.state, 'PAUSED');
  m.gear.send({ type: 'lost', id: 'built:sim', why: 'the line is down' });
  assert.deepEqual([s.now.state, s.now.why, s.now.dot === s.groups[1].devices[0].dot], ['THE LINE IS DOWN', 'THE LINE IS DOWN', true]);
  assert.equal(s.groups[1].devices[0].why, 'THE LINE IS DOWN', 'the reason is in the reader\'s language too');
  m.gear.send({ type: 'open', id: 'far:x' });
  assert.equal(s.can('screen'), false, 'not before it is there');
  for (const e of [{ type: 'opened', id: 'far:x' }, { type: 'described', id: 'far:x', params: [RANGE] }]) m.gear.send(e);
  s.inspect('far:x');
  assert.deepEqual([s.open.name, s.can('screen'), s.can('params'), s.can('files'), s.held.length], ['Handheld', true, true, false, 2]);
  assert.throws(() => built([{ id: 'z', name: 'Z', kind: 'toaster', transport: 'page' }]), /built:z: no such kind: toaster/);
  assert.throws(() => built([{ id: 'z', name: 'Z', kind: 'radio', transport: 'pigeon' }]), /no such transport: pigeon/);
  assert.deepEqual(D.TRANSPORTS, ['webrtc', 'room', 'usb', 'serial', 'http', 'page']);
});

// ---- devices on this computer, with two invented drivers
/** The browser's side of one API: handles that are allowed, one that the reader would choose. */
function api(list, ask) {
  const heard = {};
  return { allowed: [], next: null, asked: [], addEventListener: (t, fn) => { heard[t] = fn; }, fire: (t, e) => heard[t](e),
    async [list]() { return this.allowed; },
    async [ask](o) { this.asked.push(o); if (this.next instanceof Error) throw this.next; this.allowed.push(this.next); return this.next; } };
}
const named = (name, message = name) => Object.assign(new Error(message), { name });
function bench(options = {}) {
  const log = [];
  const handle = (more) => ({ vendorId: 1, productId: 2, getInfo: () => ({ usbVendorId: 3, usbProductId: 4 }), async forget() { log.push('forget'); }, ...more });
  const usb = api('getDevices', 'requestDevice'); const serial = api('getPorts', 'requestPort');
  const knobs = { fail: null, hooks: null };
  const m = D.make();
  const said = [];
  const drivers = [
    { id: 'wave', api: 'usb', name: 'Invented receiver', about: 'a band', kind: 'radio', limits: { rates: [2] }, filters: [{ vendorId: 1, productId: 2 }], code: { make: () => ({ why: (e) => `why: ${e.message}`,
      async open(h, { settings, limits }) { knobs.given = { settings, limits }; if (knobs.waits) await knobs.waits(); if (knobs.fail) throw knobs.fail; log.push('open wave'); const source = { close() { log.push('close wave'); } }; return { source, note: 'wave 1.0', close: () => source.close(), left: () => knobs.left || '' }; } }) } },
    { id: 'box', api: 'serial', name: 'Invented box', about: 'a lamp', kind: 'device', may: ['screen'], back: true, filters: [{ usbVendorId: 3, usbProductId: 4 }], code: { make: () => ({ why: (e) => `why: ${e.message}`,
      async open(h, hooks) { if (knobs.during) await knobs.during(); if (knobs.fail) throw knobs.fail; knobs.hooks = hooks; hooks.note('waking'); log.push('open box'); return { note: 'box 2.0', identity: 'number 7', params: [RANGE], async close() { log.push('close box'); } }; } }) } },
    { id: 'other', api: 'usb', name: 'Another', about: 'x', kind: 'device', filters: [{ vendorId: 9, productId: 9 }], code: { make: () => ({}) } },
  ];
  drivers.push({ ...drivers[0], id: 'twin', name: 'Its twin' }); // another record for the same device
  const own = { id: 'home:sim' };
  let source = own;
  let pending;
  const select = () => { if (pending) pending.abort(); pending = new AbortController(); return pending.signal; }; // as src/radios.js has it
  let kept = {};
  const kinds = { get: () => kept, set: (all) => { kept = all; } };
  const local = Local({ gear: m.gear, kinds, put: (f) => put(f), drivers: () => drivers, browser: options.browser || { usb, serial }, context: {}, say: (t, ...v) => t.replace(/\{(\d)\}/g, (_, i) => v[i - 1]), word: (t) => t, heard: (t) => t,
    tell: (text, bad = false) => said.push([text, bad]), opened: (id) => log.push(`opened ${id}`), select,
    async take(s) { if (knobs.taking) knobs.taking(); const was = m.gear.get().current; source = s; m.gear.send({ type: 'show', id: s.id }); if (was) m.gear.send({ type: 'closed', id: was }); },
    async leave() { const was = source; source = own; await was.close(); m.gear.send({ type: 'closed', id: was.id }); } });
  const put = m.way('local', { choose() {}, acts: (d) => local.acts(d) });
  const row = (id) => m.picture().groups.flatMap((x) => x.devices).find((d) => d.id === `local:${id}`);
  return { m, local, kinds, select, drivers, usb, serial, log, said, knobs, handle, row, act: (id, name) => local.acts(m.gear.get().devices.find((d) => d.id === `local:${id}`)).find((a) => a.act === name).run(id) };
}
test('what was allowed before is listed without a question, what no driver knows is not', async () => {
  const b = bench();
  b.usb.allowed.push(b.handle(), b.handle({ vendorId: 7 }), b.handle({ connected: false }));
  b.serial.allowed.push(b.handle());
  await b.local.refresh();
  assert.deepEqual(b.m.gear.get().devices.map((d) => [d.id, d.about, d.can]), [['local:wave-1', 'USB · a band', BAND], ['local:box-1', 'serial port · a lamp', ['screen']]]);
  const none = bench({ browser: {} });
  assert.deepEqual(await none.local.refresh(), []);
});
test('a browser that refuses to list one kind of device: it is said, the rest is listed, what was known stays', async () => {
  const b = bench();
  b.usb.allowed.push(b.handle());
  b.serial.allowed.push(b.handle());
  await b.local.refresh();
  const all = b.m.gear.get().devices.map((d) => d.id);
  b.usb.getDevices = async () => { throw new Error('not here'); };
  await b.local.refresh();
  assert.deepEqual(b.m.gear.get().devices.map((d) => d.id), all);
  assert.deepEqual([b.said.at(-1)[0].includes('not here'), b.said.at(-1)[1]], [true, true]);
  const first = bench();
  first.usb.getDevices = b.usb.getDevices;
  first.serial.allowed.push(first.handle());
  await first.local.refresh();
  assert.deepEqual(first.m.gear.get().devices.map((d) => d.id), ['local:box-1']);
});
test('a receiver takes the page and gives it back; its row says each step', async () => {
  const b = bench();
  b.usb.allowed.push(b.handle());
  await b.local.refresh();
  b.knobs.fail = new Error('busy');
  await b.local.connect('local:wave-1');
  assert.deepEqual([b.row('wave-1').word, b.row('wave-1').why, b.row('wave-1').acts], ['stopped', 'why: busy', [{ act: 'forget', label: 'Forget' }]]);
  b.knobs.fail = null;
  await b.local.connect('local:wave-1');
  assert.deepEqual([b.row('wave-1').word, b.row('wave-1').about, b.row('wave-1').acts[0].act], ['in use', 'wave 1.0', 'disconnect']);
  await b.local.connect('local:wave-1'); // again: only looked at
  assert.equal(b.log.filter((l) => l === 'open wave').length, 1);
  assert.equal(b.m.gear.get().inspected, 'local:wave-1');
  // it broke off: pressed once more, the old link goes before the new one comes
  b.m.gear.send({ type: 'failed', id: 'local:wave-1', why: 'stall' });
  assert.equal(b.row('wave-1').acts[0].act, 'disconnect');
  await b.local.connect('local:wave-1');
  assert.deepEqual(b.log.slice(-3), ['close wave', 'open wave', 'opened local:wave-1']);
  await b.act('wave-1', 'disconnect');
  assert.deepEqual(b.said.at(-1), ['disconnected', false]);
  assert.equal(b.row('wave-1').word, 'available');
});
test('another radio chosen before this one answers has the page: this one is closed, and nothing is shown', async () => {
  const b = bench();
  b.usb.allowed.push(b.handle());
  b.serial.allowed.push(b.handle());
  await b.local.refresh();
  b.knobs.waits = async () => b.select();
  await b.local.connect('local:wave-1');
  assert.deepEqual([b.log, b.row('wave-1').word], [['open wave', 'close wave'], 'available']);
  b.knobs.waits = null;
  b.knobs.taking = b.select; // chosen while the page takes this one: who has the page now closes it
  await b.local.connect('local:wave-1');
  assert.ok(!b.log.includes('opened local:wave-1'));
  b.knobs.taking = null;
  // a device beside the radio ends no choice
  const choice = b.select();
  await b.local.connect('local:box-1');
  assert.equal(choice.aborted, false);
});
test('unplugged, it is said; another device that takes the page ends its link', async () => {
  const b = bench();
  const h = b.handle();
  b.usb.allowed.push(h);
  await b.local.refresh();
  await b.local.connect('local:wave-1');
  await b.usb.fire('disconnect', { device: h });
  assert.deepEqual(b.said.at(-1), ['Invented receiver was unplugged', false]);
  await b.usb.fire('disconnect', { device: h }); // not in use: the list is read again, nothing is said
  await b.usb.fire('disconnect', { device: {} });
  await b.local.connect('local:wave-1');
  b.m.gear.send({ type: 'closed', id: 'local:wave-1' });
  assert.equal(b.local.link('local:wave-1'), null);
  assert.equal(b.local.link('local:none'), null);
  await b.local.connect('local:wave-1');
  await b.act('wave-1', 'disconnect');
  await b.act('wave-1', 'forget');
  assert.equal(b.log.at(-1), 'forget');
});
test('what a closed device leaves to do stands in its row, whoever closed it, until it is unplugged or opened again', async () => {
  const b = bench();
  const h = b.handle();
  b.usb.allowed.push(h);
  await b.local.refresh();
  const row = () => [b.row('wave-1').word, b.row('wave-1').why];
  b.knobs.left = 'unplug it';
  await b.local.connect('local:wave-1');
  await b.act('wave-1', 'disconnect');
  assert.deepEqual([row(), b.said.at(-1)], [['stopped', 'unplug it'], ['unplug it', true]]);
  await b.local.connect('local:wave-1');
  assert.deepEqual(row(), ['in use', '']);
  b.m.gear.send({ type: 'closed', id: 'local:wave-1' }); // another radio took the page
  assert.deepEqual(row(), ['stopped', 'unplug it']);
  await b.usb.fire('disconnect', { device: h });
  assert.deepEqual(row(), ['available', '']);
  b.knobs.waits = async () => b.select(); // another one chosen while it is opened
  await b.local.connect('local:wave-1');
  assert.deepEqual(row(), ['stopped', 'unplug it']);
  b.knobs.waits = null;
  await b.local.connect('local:wave-1');
  await b.usb.fire('disconnect', { device: h }); // unplugged in use: nothing is left to do
  assert.deepEqual([row(), b.said.at(-1)], [['available', ''], ['Invented receiver was unplugged', false]]);
});
test('the browser\'s window: chosen, closed, forbidden and broken', async () => {
  const b = bench();
  for (const [e, re, bad] of [[named('NotFoundError'), /^no device chosen/, false], [named('SecurityError'), /may not ask for it/, true], [named('Error', 'odd'), /^odd$/, true]]) {
    b.serial.next = e;
    if (bad) await assert.rejects(b.local.add('box', 'serial', {}), (x) => re.test(x.message)); else assert.match(await b.local.add('box', 'serial', {}), re);
    assert.deepEqual(b.said.at(-1), ['', false], 'what is said is for who asked');
  }
  assert.deepEqual(b.serial.asked[0], { filters: [{ usbVendorId: 3, usbProductId: 4 }] });
  b.serial.next = b.handle();
  assert.equal(await b.local.add('box', 'serial', {}), '');
  assert.deepEqual([b.row('box-1').word, b.m.gear.get().current, b.local.link('local:box-1').note], ['connected', null, 'box 2.0'], 'it takes nothing from the spectrum');
  b.local.letGo();
  assert.equal(b.log.at(-1), 'close box');
  await b.local.forget('local:box-1');
  assert.deepEqual(b.said.slice(-2).map(([t]) => t.split(':')[0]), ['disconnected', 'forgotten']);
  b.local.letGo();
});
test('a type is added with what was set: the one device at rest without a question, else the reader\'s choice', async () => {
  const b = bench();
  b.usb.allowed.push(b.handle());
  await b.local.refresh();
  assert.equal(await b.local.add('twin', 'usb', { rate: 2 }), '');
  assert.deepEqual([b.usb.asked.length, b.knobs.given], [0, { settings: { rate: 2 }, limits: { rates: [2] } }]);
  assert.deepEqual([b.row('wave-1'), b.row('twin-1').name], [undefined, 'Its twin'], 'the row is named as it was chosen');
  assert.deepEqual(b.kinds.get(), { 'usb:1:2': 'twin' }, 'and kept for the next visit');
  b.drivers.pop(); // its record is taken away while it runs
  await b.local.refresh();
  assert.equal(b.row('twin-1').name, 'Its twin');
  await b.act('twin-1', 'disconnect');
  assert.deepEqual([b.row('twin-1'), b.row('wave-2').name], [undefined, 'Invented receiver']);
  b.usb.allowed.push(b.handle()); // two at rest: the browser asks which
  await b.local.refresh();
  [b.usb.next] = b.usb.allowed;
  b.knobs.fail = new Error('busy');
  await assert.rejects(b.local.add('wave', 'usb', {}), /^Error: why: busy$/);
  assert.equal(b.usb.asked.length, 1);
  assert.deepEqual(b.kinds.get(), { 'usb:1:2': 'wave' });
  await b.act('wave-3', 'forget');
  assert.deepEqual(b.kinds.get(), {}, 'forgotten with the device');
  b.usb.allowed[0].forget = async () => { throw new Error('kept'); };
  await b.act('wave-2', 'forget');
  assert.deepEqual(b.said.at(-1), ['kept', true]);
});
test('a type whose only device is in use already: it is said that nothing was set, and nothing is opened anew', async () => {
  const b = bench();
  b.usb.allowed.push(b.handle());
  await b.local.refresh();
  assert.equal(await b.local.add('wave', 'usb', { rate: 1 }), '');
  [b.usb.next] = b.usb.allowed;
  for (const id of ['wave', 'twin']) assert.equal(await b.local.add(id, 'usb', { rate: 2 }), 'Invented receiver is in use already, and nothing was set: set it in the pane Device, or disconnect it first');
  assert.deepEqual([b.log.filter((l) => l === 'open wave').length, b.knobs.given.settings, b.row('wave-1').word, b.kinds.get()], [1, { rate: 1 }, 'in use', { 'usb:1:2': 'wave' }]);
  await b.act('wave-1', 'disconnect');
  assert.equal(await b.local.add('wave', 'usb', { rate: 2 }), '');
  assert.deepEqual(b.knobs.given.settings, { rate: 2 });
});
test('what the browser no longer allows is asked for again', async () => {
  const b = bench();
  b.usb.allowed.push(b.handle());
  await b.local.refresh();
  b.usb.allowed.length = 0; // taken back in the browser's own settings
  await b.local.refresh();
  b.usb.next = b.handle();
  assert.equal(await b.local.add('wave', 'usb', {}), '');
  assert.equal(b.usb.asked.length, 1);
});
test('a device just chosen in the browser\'s window is taken, though the browser refuses to list its devices', async () => {
  for (const [id, way, list] of [['wave', 'usb', 'getDevices'], ['box', 'serial', 'getPorts']]) {
    const b = bench();
    b[way][list] = async () => { throw new Error('no list today'); };
    await b.local.refresh();
    b[way].next = b.handle();
    assert.equal(await b.local.add(id, way, {}), '');
    assert.equal(b.row(`${id}-1`).word, id === 'wave' ? 'in use' : 'connected');
    assert.equal(b.m.gear.get().devices.length, 1, 'once in the list');
    assert.deepEqual(b.said.at(-1), ['', false], 'it works: the refusal of the list is no longer the last word');
    await b.act(`${id}-1`, 'disconnect');
    b.knobs.fail = new Error('busy');
    await assert.rejects(b.local.add(id, way, {}), /^Error: why: busy$/, 'and what is wrong with it is said in its own words');
  }
});
test('a device chosen in the browser\'s window that is not connected: a sentence says so, and nothing is opened', async () => {
  for (const known of [false, true]) {
    const b = bench();
    b.serial.next = b.handle();
    if (known) { b.serial.allowed.push(b.serial.next); await b.local.refresh(); }
    b.serial.next.connected = false;
    await assert.rejects(b.local.add('box', 'serial', {}), { message: 'the chosen device is not connected: plug it in, and choose it again' });
    assert.deepEqual([b.log, b.m.gear.get().devices], [[], []]);
    b.serial.next.connected = true;
    if (known) b.serial.allowed.pop();
    assert.equal(await b.local.add('box', 'serial', {}), '', 'plugged in, it is taken');
    assert.equal(b.row('box-1').word, 'connected');
  }
});
test('a cable that comes loose while it is opened is no farewell; a refused permission is', async () => {
  const b = bench();
  b.serial.allowed.push(b.handle());
  await b.local.refresh();
  let turns = 0;
  b.knobs.during = async () => { turns += 1; if (turns > 1) { b.knobs.fail = null; return; } b.knobs.fail = named('NetworkError', 'lost'); await b.serial.fire('connect', { target: b.serial.allowed[0] }); };
  await b.local.connect('local:box-1');
  assert.deepEqual([turns, b.row('box-1').word], [2, 'connected'], 'it came back meanwhile, and is opened again');
  await b.act('box-1', 'disconnect');
  // plugged in twice in a row, and the first opening fails: the second is not lost
  b.knobs.during = null;
  b.knobs.fail = named('NetworkError', 'busy');
  await b.local.connect('local:box-1');
  turns = 0;
  b.knobs.during = async () => { turns += 1; await new Promise(setImmediate); if (turns > 1) b.knobs.fail = null; };
  b.serial.fire('connect', { target: b.serial.allowed[0] });
  b.serial.fire('connect', { target: b.serial.allowed[0] });
  for (let i = 0; i < 5; i += 1) await new Promise(setImmediate);
  assert.deepEqual([turns, b.row('box-1').word], [2, 'connected']);
  await b.act('box-1', 'disconnect');
  b.knobs.during = null;
  for (const [fail, comes] of [[named('NetworkError', 'busy'), 'connected'], [named('SecurityError', 'no'), 'stopped']]) {
    b.knobs.fail = fail;
    await b.local.connect('local:box-1');
    assert.equal(b.row('box-1').word, 'stopped');
    b.knobs.fail = null;
    b.serial.fire('connect', { target: b.serial.allowed[0] });
    await new Promise(setImmediate);
    assert.equal(b.row('box-1').word, comes, fail.name);
    if (comes === 'connected') await b.act('box-1', 'disconnect');
  }
});
test('one that is worked in its pane comes back when it is plugged in again, if it was in use', async () => {
  const b = bench();
  b.serial.allowed.push(b.handle());
  await b.local.refresh();
  const plug = async (h = b.handle()) => { b.serial.fire('connect', { target: h }); await new Promise(setImmediate); };
  await plug(); // never used: it stays where it is
  assert.equal(b.row('box-1').word, 'available');
  assert.deepEqual([b.local.identity('local:box-1'), b.local.identity('none')], [null, null], 'nothing is known before it answers');
  await b.local.connect('local:box-1');
  assert.equal(b.local.identity('local:box-1'), 'number 7', 'its own word for which one it is');
  b.serial.allowed.length = 0;
  await b.serial.fire('disconnect', { target: {} }); // another port
  b.knobs.hooks.gone('pulled out');
  await new Promise(setImmediate);
  assert.deepEqual([b.row('box-1').word, b.row('box-1').why], ['stopped', 'pulled out']);
  await plug(b.handle({ getInfo: () => ({}) })); // something else was plugged in
  await plug(); // another one, that this page may not use

  assert.equal(b.row('box-1').word, 'stopped');
  b.serial.allowed.push(b.handle()); // the browser names it anew
  await plug();
  assert.equal(b.row('box-1'), undefined);
  assert.equal(b.row('box-2').word, 'connected');
  b.knobs.hooks.gone('pulled out');
  await plug(); // the same handle
  assert.equal(b.row('box-2').word, 'connected');
  b.m.gear.send({ type: 'closed', id: 'local:box-2' });
  b.m.gear.send({ type: 'open', id: 'local:box-2' });
  assert.deepEqual(b.row('box-2').acts, [], 'nothing to press while it connects');
});
