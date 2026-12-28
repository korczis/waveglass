// A page keeps one WebRTC connection to its radio. One that was lost it closes, and makes one more: a count
// alone cannot tell that from a page that calls twice for no reason. So each connection's states are written
// down with their times, and the verdict reads them.
'use strict';
const LOST_MS = 5000; // src/remote.js: so long a connection may be "disconnected" before the page gives it up
const EARLY_MS = 50; // a timer's own inexactness

/** Runs in the page before its scripts: window.__pcs holds the connections, window.__pcLog what became of them. */
exports.record = () => {
  const Real = window.RTCPeerConnection;
  window.__pcs = [];
  window.__pcLog = [];
  window.RTCPeerConnection = function (config) {
    const pc = new Real({ ...config, iceServers: [] });
    const n = window.__pcs.push(pc);
    const note = (what) => window.__pcLog.push({ n, at: Math.round(performance.now()), what });
    // what only explains a failure and is no state of the connection: the verdict does not read it
    const aside = (what) => window.__pcLog.push({ n, at: Math.round(performance.now()), what, more: true });
    let open = false;
    note('made');
    pc.addEventListener('connectionstatechange', () => note(pc.connectionState));
    pc.addEventListener('iceconnectionstatechange', () => aside(`ice ${pc.iceConnectionState}`));
    const close = pc.close.bind(pc);
    /** Each way that was tried, by the kinds of its two ends: no address, for a log is public. */
    const ways = async () => {
      const stats = [...(await pc.getStats()).values()];
      const kind = (id) => stats.find((s) => s.id === id)?.candidateType;
      const tried = stats.filter((s) => s.type === 'candidate-pair').map((s) => `${kind(s.localCandidateId)}-${kind(s.remoteCandidateId)} ${s.state} asked ${s.requestsSent} answered ${s.responsesReceived} was asked ${s.requestsReceived}`);
      const dtls = stats.find((s) => s.type === 'transport')?.dtlsState;
      aside(`never opened: dtls ${dtls}; ${tried.join('; ') || 'no way was tried'}`);
    };
    pc.close = () => { note('closed'); if (!open) ways().catch(() => aside('never opened, and says nothing')); close(); }; // the browser tells nobody of a close by the page itself
    const channel = pc.createDataChannel.bind(pc);
    pc.createDataChannel = (label, ...more) => {
      const ch = channel(label, ...more);
      if (label === 'api') {
        ch.addEventListener('open', () => { open = true; aside('api channel open'); });
        ch.addEventListener('close', () => note('api channel closed'));
      }
      return ch;
    };
    return pc;
  };
};

/** The log as one line, for a failure's message: `1: made 120, connected 480 | 2: made 9120`. */
exports.told = (log) => [...new Set(log.map((e) => e.n))]
  .map((n) => `${n}: ${log.filter((e) => e.n === n).map((e) => `${e.what} ${e.at}`).join(', ')}`).join(' | ') || 'none was made';

/** The first call opened on its first connection. One that did not is a fault of its own, not of what a step
 *  does next: on this computer nothing stands between the two ends. */
exports.opened = (all) => {
  const log = all.filter((e) => !e.more);
  const made = new Set(log.map((e) => e.n)).size;
  const first = log.filter((e) => e.n === 1).map((e) => e.what);
  if (made === 1 && first.includes('connected') && !first.includes('closed')) return;
  const why = first.includes('connected') ? 'the first opened and did not last' : 'the first never opened';
  throw new Error(`THE FIRST CALL needed ${made} connections: ${why}; a call on loopback should open at once (ms: ${exports.told(all)})`);
};

/** `kept`: one connection, never lost. `replaced`: one was lost, that one is closed, and one more stands.
 *  Anything else throws, with the log. */
exports.verdict = (whole) => {
  const log = whole.filter((e) => !e.more);
  const refuse = (why) => { throw new Error(`${why} (ms: ${exports.told(whole)})`); };
  const all = [...new Set(log.map((e) => e.n))].map((n) => {
    const its = log.filter((e) => e.n === n);
    const closed = its.find((e) => e.what === 'closed');
    // the browser's own verdict, or "disconnected" with nothing better for as long as the page waits
    // one that never opened was not lost: it is the first call's fault, or the next one's
    const up = its.findIndex((e) => e.what === 'connected');
    const lost = up >= 0 && its.slice(up).some((e, i, after) => e.what === 'failed'
      || (e.what === 'disconnected' && after[i + 1] && after[i + 1].at - e.at >= LOST_MS - EARLY_MS));
    return { n, made: its[0].at, closed, lost, stands: !closed && its.findLast((e) => /^(connected|disconnected|failed)$/.test(e.what))?.what === 'connected' };
  });
  const lost = all.filter((c) => c.lost);
  if (!lost.length) {
    if (all.length !== 1) refuse(`${all.length} connections, though none was lost`);
    if (all[0].closed) refuse('the connection was closed, though it was not lost');
    return 'kept';
  }
  if (lost.length > 1) refuse(`${lost.length} connections were lost`);
  if (all.length !== 2) refuse(`one connection was lost, and there are ${all.length} instead of 2`);
  const [first, second] = all;
  if (first !== lost[0] || !first.closed) refuse('the connection that was lost is not the one that was closed');
  if (second.made < first.closed.at) refuse('a second connection was made before the lost one was closed');
  if (!second.stands) refuse('the connection made in its place does not stand');
  return 'replaced';
};
