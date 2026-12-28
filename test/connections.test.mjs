// What counts as one connection too many (test/connections.cjs). Run: node --test test/connections.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import connections from './connections.cjs';

const { opened, told, verdict } = connections;
/** `log('1 made 0', '1 connected 300')` */
const log = (...lines) => lines.map((l) => { const [, n, what, at] = /^(\d) (.+) (\d+)$/.exec(l); return { n: Number(n), what, at: Number(at) }; });
const UP = ['1 made 100', '1 connecting 200', '1 connected 400'];
const NEXT = ['2 made 9100', '2 connecting 9200', '2 connected 9400'];

test('one connection that was never lost is kept, also when it wavered for less than five seconds', () => {
  assert.equal(verdict(log(...UP)), 'kept');
  assert.equal(verdict(log(...UP, '1 disconnected 3000', '1 connected 7000')), 'kept');
  assert.equal(verdict(log(...UP, '1 disconnected 3000')), 'kept'); // not given up yet
});

test('a lost one is replaced by exactly one: after five seconds, or at once when the browser gives it up', () => {
  assert.equal(verdict(log(...UP, '1 disconnected 3000', '1 closed 8001', ...NEXT)), 'replaced');
  assert.equal(verdict(log(...UP, '1 disconnected 3000', '1 failed 3500', '1 closed 3500', ...NEXT)), 'replaced');
});

test('a second connection though none was lost is refused, with what became of each', () => {
  assert.throws(() => verdict(log(...UP, ...NEXT)), /^Error: 2 connections, though none was lost \(ms: 1: made 100, connecting 200, connected 400 \| 2: made 9100, /);
  assert.throws(() => verdict(log(...UP, '1 disconnected 3000', '1 closed 3050', ...NEXT)), /2 connections, though none was lost/);
  assert.throws(() => verdict(log(...UP, '1 api channel closed 5000', '1 closed 5000', ...NEXT)), /though none was lost .*api channel closed 5000/);
  assert.throws(() => verdict(log(...UP, '1 closed 5000')), /closed, though it was not lost/);
});

test('a lost one that is not closed, or that brings more or less than one that stands, is refused', () => {
  const lost = [...UP, '1 disconnected 3000', '1 closed 8000'];
  assert.throws(() => verdict(log(...lost)), /there are 1 instead of 2/);
  assert.throws(() => verdict(log(...lost, ...NEXT, '3 made 9500')), /there are 3 instead of 2/);
  assert.throws(() => verdict(log(...UP, '1 failed 3000', ...NEXT)), /is not the one that was closed/);
  assert.throws(() => verdict(log(...UP, ...NEXT, '2 failed 9900', '2 closed 9900')), /is not the one that was closed/);
  assert.throws(() => verdict(log(...UP, '2 made 7000', '2 connected 7300', '1 disconnected 2000', '1 closed 8000')), /made before the lost one was closed/);
  assert.throws(() => verdict(log(...lost, '2 made 9100')), /does not stand/);
  assert.throws(() => verdict(log(...lost, ...NEXT, '2 failed 9900')), /2 connections were lost/);
  assert.throws(() => verdict([]), /0 connections.*none was made/);
  assert.equal(told([]), 'none was made');
});

test('what a connection went through is written down, with the ways it tried when it never opened', async () => {
  const stats = new Map([{ id: 'l', candidateType: 'host' }, { id: 'r', candidateType: 'prflx' }, { type: 'transport', dtlsState: 'connecting' },
    { type: 'candidate-pair', localCandidateId: 'l', remoteCandidateId: 'r', state: 'in-progress', requestsSent: 9, responsesReceived: 0, requestsReceived: 7 }].map((s, i) => [i, s]));
  class Peer extends EventTarget {
    getStats() { return this.dumb ? Promise.reject(new Error('gone')) : Promise.resolve(this.bare ? new Map() : stats); }
    createDataChannel() { return new EventTarget(); }
    close() { this.ended = true; }
  }
  globalThis.window = { RTCPeerConnection: Peer };
  try {
    connections.record();
    const { __pcs: all, __pcLog: said } = window;
    const make = () => { new window.RTCPeerConnection({ iceServers: ['stun:x'] }); return all.at(-1); };
    const turn = (pc, what, state) => { pc[what === 'connectionstatechange' ? 'connectionState' : 'iceConnectionState'] = state; pc.dispatchEvent(new Event(what)); };
    const lost = make();
    lost.createDataChannel('api');
    lost.createDataChannel('frames');
    turn(lost, 'iceconnectionstatechange', 'checking');
    turn(lost, 'connectionstatechange', 'connecting');
    lost.close();
    assert.ok(lost.ended);
    Object.assign(make(), { dumb: true }).close();
    Object.assign(make(), { bare: true }).close();
    const good = make();
    const api = good.createDataChannel('api');
    turn(good, 'connectionstatechange', 'connected');
    api.dispatchEvent(new Event('open'));
    api.dispatchEvent(new Event('close'));
    good.close();
    await new Promise((r) => { setTimeout(r, 5); });
    const of = (n) => said.filter((e) => e.n === n).map((e) => e.what);
    assert.deepEqual(of(1), ['made', 'ice checking', 'connecting', 'closed', 'never opened: dtls connecting; host-prflx in-progress asked 9 answered 0 was asked 7']);
    assert.deepEqual(of(2), ['made', 'closed', 'never opened, and says nothing']);
    assert.deepEqual(of(3), ['made', 'closed', 'never opened: dtls undefined; no way was tried']);
    assert.deepEqual(of(4), ['made', 'connected', 'api channel open', 'api channel closed', 'closed']);
    // what explains is told and judges nothing: it stands inside the five seconds here, and the first was still lost
    const lostOne = log(...UP, '1 disconnected 3000', '1 closed 8001', ...NEXT);
    assert.equal(verdict([...lostOne.slice(0, 4), { n: 1, what: 'ice disconnected', at: 3001, more: true }, ...lostOne.slice(4)]), 'replaced');
    assert.throws(() => opened(said.filter((e) => e.n === 1)), /the first never opened; .*was asked 7/);
  } finally { delete globalThis.window; }
});

// An example, written by hand: the first call is given up after the page's 12 s, and a second one connects. Run
// 52029082473 may have been this or a connection that was lost: its log says only `2 !== 1`, and the cause is open.
const NEVER = ['1 made 100', '1 connecting 3200', '1 closed 15300', '2 made 16300', '2 connecting 16500', '2 connected 16700'];

test('a first call that needed more than one connection is named as that, with the times', () => {
  assert.equal(opened(log(...UP)), undefined);
  assert.equal(opened(log(...UP, '1 disconnected 3000')), undefined);
  assert.throws(() => opened(log(...NEVER)), /^Error: THE FIRST CALL needed 2 connections: the first never opened; .*1: made 100, connecting 3200, closed 15300 \| 2: made 16300/);
  assert.throws(() => opened(log(...UP, '1 failed 900', '1 closed 900', ...NEXT)), /needed 2 connections: the first opened and did not last/);
  assert.throws(() => opened(log('1 made 100')), /needed 1 connections: the first never opened/);
});

test('a connection that never opened does not count as one that was lost', () => {
  assert.throws(() => verdict(log(...NEVER)), /2 connections, though none was lost/);
  assert.throws(() => verdict(log('1 made 100', '1 connecting 200', '1 failed 9000', '1 closed 9000', '2 made 9900', '2 connected 9990')), /though none was lost/);
});

test('the page waits as long as the verdict says', () => {
  const read = (f) => /const LOST_MS = (\d+);/.exec(readFileSync(new URL(f, import.meta.url), 'utf8'))[1];
  assert.equal(read('./connections.cjs'), read('../src/remote.js'));
});
