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
