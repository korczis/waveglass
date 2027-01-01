// A recording that is whole, or says where it is not. A block of sound says which samples it holds (the head of
// native/core/sound.rs: run, count, first, at), so a piece that the line dropped is known by its number, asked of
// the radio again while the radio still has it, and put where it belongs. What the radio no longer has is silence of
// the right length and is counted. A retune makes no samples and no hole: the numbers go on after it.
//
//   const whole = WaveglassWhole({ rate, channels, write, again, after })
//   whole.take(f32, head)     each block of the source as it came; no head: nobody knows what is missing
//   whole.quiet()             for how many seconds nothing has come, once that is longer than a second
//   await whole.finish(ms)    what is on its way is waited for, `ms` at the most; then
//   whole.told()              { frames, gaps, waiting, known }, and of a gap { at, frames, about, left }: `about` it was
//                             reckoned and not counted, and with 0 frames nobody knows how long it is; `left` it is too
//                             long to be written as silence. `more` sums up the gaps past the first 10000; `end` is
//                             'unknown' where nothing proved that the recording has its end
//
// A recording ends with the sound that could have come by the moment of finish(): what the radio had made by then, less
// the way of a block that is quick. What came last does not prove that nothing was lost behind it, so the next block of
// the live sound or the radio's own word is waited for; nothing made later is taken.
//
// `again({ run, first, count }, { signal })` answers with the blocks the radio still has of that piece, [{ head, samples }], and
// after them a head of no samples that says where its numbers stand now. `again.from()`, where there is one, is the
// first head this source gives anything from; null: none yet. `after` is the head of the block before the recording.
// The live sound goes first: one piece is asked for at a time, and only while nothing is lost and
// nothing comes late. Once the recording is over, small pieces are asked for on a line that never is calm, too.
// A Worker that makes sound itself (src/dsp.js) is given this function as text.
(function () {
function wholeOf(g) {
  const HEAD = 28;
  const SAMPLE = 4;
  const MEDIA = 'application/vnd.waveglass.numbered';
  const MOST = 2 ** 20;       // samples of one block, as native/core/sound.rs has it
  const KEPT_MS = 60000;      // how long a radio keeps its sound
  const PIECE = 4800;         // samples asked for at first: 19 kB, 0.1 s of sound
  const PIECE_MOST = 19200;   // and at the most: 0.4 s, where the radio would forget or no live sound is there to hold up
  const SLOW_MS = 200;        // so much later than twice the quickest answer the line is full
  const CALM_MS = 500;        // so long nothing new was lost before a piece is asked for
  const LATE_MS = 300;        // a block so much later than the quickest is the first sign of a full line: half of the cushion
  const LAG_MS = 10000;       // the quickest of the last 10 to 20 s: two clocks drift apart
  const FILE_MS = 2000;       // a recording that ended waits so long for a calm that does not come
  const FLOWS_MS = 300;       // the live sound comes: its last block is no older
  const GONE_MS = 3000;       // there is no live sound to hold up
  const PATIENCE_MS = 15000;  // a recording that ended waits so long for a piece, and after each that came
  const SPARE_MS = 2000;      // how much later than its time a block may come, and all the silence beyond the time that passed
  const LOOK_MS = 100;
  const QUIET_MS = 1000;      // so long without a block is told
  const HEARD_MS = 20;        // less than that is no reckoning
  const LONG_S = 600;         // a longer gap is told and not written
  const AT_ONCE_S = 10;       // silence written in one go: the page is not held up
  const GAPS = 10000;         // gaps told one by one: a recording has no end of its own, and a bad line makes many a minute
  let streams = 0;            // each stream of a radio without numbers of its own counts from 0

  /** The head a block begins with; null for what is none. */
  function headOf(bytes, at = 0) {
    if (bytes.length - at < HEAD) return null;
    const v = new DataView(bytes.buffer, bytes.byteOffset + at, HEAD);
    const long = (i) => v.getUint32(i, true) + v.getUint32(i + 4, true) * 2 ** 32;
    const head = { run: long(0), count: v.getUint32(8, true), first: long(12), at: long(20) };
    return head.count <= MOST ? head : null;
  }
  /** Cuts the bytes of a stream into its blocks, however they come: [{ head, samples }], samples as bytes. */
  function parser() {
    let held = new Uint8Array(0);
    const stream = (streams += 1);
    return (bytes) => {
      if (held.length) { const all = new Uint8Array(held.length + bytes.length); all.set(held); all.set(bytes, held.length); held = all; } else held = bytes;
      const out = [];
      let at = 0;
      while (held.length - at >= HEAD) {
        const head = headOf(held, at);
        if (!head) throw new Error('the radio sent no numbered sound');
        if (!head.run) head.stream = stream;
        const end = at + HEAD + head.count * SAMPLE;
        if (end > held.length) break;
        out.push({ head, samples: held.slice(at + HEAD, end) });
        at = end;
      }
      held = held.slice(at);
      return out;
    };
  }

  const endOf = (h) => h.first + h.count;
  /** The most bytes that are read of an answer about `count` samples: twice what they take, and the heads of small blocks. */
  const answer = (count) => 2 * SAMPLE * count + 4096;
  /** 16-bit little-endian samples as numbers from -1 to 1. */
  function floats(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset);
    return Float32Array.from({ length: bytes.length >> 1 }, (_, i) => v.getInt16(i * 2, true) / 32768);
  }
  /** Whether two heads count from the same beginning. Run 0 is a radio that gives no numbers: they are those of one stream. */
  const same = (a, b) => a.run === b.run && (a.run > 0 || a.stream === b.stream);
  /** How block `b` follows block `a`: samples missing between them, whether they were counted or reckoned by the
   *  radio's clock (`about`), and samples at its beginning that are there already (proofs/Waveglass/Whole.lean). */
  function step(a, b, rate) {
    if (!same(a, b)) {
      const between = Math.max(0, b.at - Math.floor((b.count * 1e6) / rate) - a.at);
      return { gap: Math.floor((between * rate) / 1e6), about: true, had: 0 };
    }
    return { gap: Math.max(0, b.first - endOf(a)), about: false, had: Math.min(Math.max(0, endOf(a) - b.first), b.count) };
  }
  /** A piece of `piece.count` samples as what came of it and what did not, in order. */
  function filled(piece, blocks) {
    const out = [];
    let at = piece.first;
    const end = endOf(piece);
    const lost = (to) => { if (to > at) out.push({ lost: to - at }); };
    for (const b of [...blocks].sort((x, y) => x.head.first - y.head.first)) {
      const from = Math.max(at, b.head.first);
      const to = Math.min(end, endOf(b.head));
      if (b.head.run !== piece.run || from >= to) continue;
      lost(from);
      out.push({ samples: b.samples, from: from - b.head.first, to: to - b.head.first });
      at = to;
    }
    lost(end);
    return out;
  }

  /** The numbers a page gives where it makes the sound itself, from the numbers of what it makes it of. */
  function numbers(rate) {
    let run = 0;
    let stream = 0;
    let next = 0;
    let part = 0;
    return {
      /** `samples` of the source, which has `from` a second, went by and no sound was made of them. */
      pass(samples, from) { const owed = part + samples * rate; next += Math.floor(owed / from); part = owed % from; },
      /** Something was lost and nobody counted it; 0 where the source gives no numbers. */
      again(numbered = true) { run = numbered ? Math.max(run + 1, Date.now() * 1000) : 0; stream = numbered ? 0 : (streams += 1); next = 0; part = 0; },
      head(count) { const head = { run, count, first: next, at: Date.now() * 1000, ...(stream && { stream }) }; next += count; return head; },
    };
  }

  function whole({ rate, channels, write, again = null, after = null, now = () => performance.now(), wall = () => Date.now(),
    every = (fn) => { const t = setInterval(fn, LOOK_MS); return () => clearInterval(t); } }) {
    const samples = (ms) => Math.floor((ms * rate) / 1000);
    const clocks = () => ({ now: now(), wall: wall() });
    // a computer that slept stops one of the two clocks
    const since = (from) => Math.max(now() - from.now, wall() - from.wall);
    const line = [];          // what waits behind a hole: { data } | { hole, since } | { lost, about }
    const gaps = [];
    const more = { gaps: 0, frames: 0, open: 0, left: 0 }; // those past the first GAPS: how many, how long, without a length, too long
    let newest = null;        // the gap of them all that came last
    let frames = 0;           // written
    let known = true;
    let any = false;          // a block came
    let last = after;         // the head of the newest block
    let spare = 0;            // samples that may still be missing: the time that passed, without what came of it
    let came = clocks();      // when it came, and before it when the recording began
    let lostAt = -Infinity;   // when a hole was seen last
    let lag = { best: Infinity, before: Infinity, until: 0 }; // the quickest way of a block, by the two clocks
    let asking = null;        // what is asked for now: { it, since, off }
    let rest = 0;             // when a piece may be asked for again, after the way to the radio failed
    let trip = 0;             // how long the last piece took
    let quick = Infinity;     // and the quickest
    let size = PIECE;         // samples asked for at a time: more while the line takes them easily
    let ending = null;        // { resolve, since, until, most, tail } once the recording ended
    // tail: { after, count, until, asked }: what is made after the head `after` and by `until`, the radio's clock in ms,
    // is part of the recording, `count` samples at the most; null once that is settled
    let unproven = false;     // nobody said whether the end is there
    let closed = false;       // and all of it is written
    let stop = null;          // the watch over the holes

    const tooLong = (count) => count > LONG_S * rate;
    function mark(gap) {
      newest = gap;
      if (gaps.length < GAPS) { gaps.push(gap); return; }
      more.gaps += 1; more.frames += gap.frames;
      if (!gap.frames) more.open += 1;
      if (gap.left) more.left += gap.frames;
    }
    function silence(count, about) {
      const before = newest;
      if (tooLong(count)) { mark({ at: frames, frames: count, about, left: true }); return 0; }
      if (before && !before.left && before.at + before.frames === frames) {
        if (before !== gaps.at(-1)) more.frames += count;
        before.frames += count; before.about = before.about || about;
      } else mark({ at: frames, frames: count, about });
      for (let left = count; left > 0; left -= rate) write(new Float32Array(Math.min(left, rate) * channels));
      frames += count;
      return count;
    }
    function flush() {
      let room = AT_ONCE_S * rate;
      while (line.length && !line[0].hole && room > 0) {
        const it = line[0];
        if (it.data) { write(it.data); frames += it.data.length / channels; line.shift(); continue; }
        const n = tooLong(it.lost) ? it.lost : Math.min(it.lost, room);
        room -= silence(n, it.about);
        if (n < it.lost) it.lost -= n; else line.shift();
      }
      if (line.length || ending?.tail) { stop = stop || every(look); return; }
      if (stop) { stop(); stop = null; }
      if (ending) { closed = true; giveUp(); ending.resolve(); }
    }
    const first = () => line.findIndex((it) => it.hole);
    /** The question under way is called off: nobody waits for its answer. */
    function giveUp() { const was = asking; asking = null; if (was) was.off.abort(); }
    /** What is owed of a hole. Behind the end of a recording the numbers go on, and what the clock puts there is not owed. */
    const owed = ({ tail, first: from, count }) => (tail ? Math.min(count, Math.max(0, tail.limit - from)) : count);
    /** The first `n` samples of a hole as missing for good. At the end of a recording none was counted. */
    function missed(hole, n) {
      const count = owed({ ...hole, count: n });
      return count ? [{ lost: count, about: !!hole.tail }] : [];
    }
    /** How many samples of a block were made by `until`. */
    const before = (head, until) => Math.min(head.count, Math.max(0, head.count - Math.ceil(((head.at / 1000 - until) * rate) / 1000 - 0.05)));
    /** Whether a piece would hold up no live sound. */
    function calm(t) {
      const idle = t - came.now;
      // a line that never is calm carries small pieces all the same, and once the recording is over they are for the file
      return (t - lostAt >= CALM_MS || (ending && t - ending.since >= FILE_MS)) && (idle <= FLOWS_MS || idle >= GONE_MS);
    }
    /** The live sound is lost, or late: whatever is asked for now is small, and waits. */
    function strained(t) { lostAt = t; size = PIECE; }
    /** Whether this block took much longer than the quickest. `at` is when its last sample was made, so a retune is no delay. */
    function late(head, t) {
      if (!head.at) return false;
      const took = t - head.at / 1000;
      if (last && !same(last, head)) lag = { best: Infinity, before: Infinity, until: 0 };
      if (t > lag.until) lag = { best: Infinity, before: lag.best, until: t + LAG_MS };
      lag.best = Math.min(lag.best, took);
      return took - Math.min(lag.best, lag.before) > LATE_MS;
    }
    /** The number of the oldest sample the radio still has once an answer to a question of now is here. */
    function edge(hole, seen, t) {
      const idle = t - came.now;
      const newest = same(last, hole) ? endOf(last) + (idle > FLOWS_MS ? samples(idle) : 0) : endOf(hole) + samples(t - seen);
      return newest + samples(trip - KEPT_MS);
    }
    /** The most to ask for now: all that is owed is to be here in half the time that the radio keeps the oldest of it, or
     *  that a recording which ended waits. So little is asked for in small pieces and much in larger ones. */
    function most({ hole, since: seen }, t) {
      if (t - came.now >= GONE_MS) return PIECE_MOST;
      const left = Math.min(hole.first - edge(hole, seen, t), ending ? samples(ending.most - t) : Infinity);
      const all = line.reduce((n, it) => n + (it.hole ? owed(it.hole) : 0), 0);
      return Math.min(PIECE_MOST, Math.max(PIECE, Math.ceil((2 * all * samples(trip)) / Math.max(1, left))));
    }
    /** How many samples at the beginning of a hole nobody can give by the time they could come: the radio keeps its
     *  newest minute, and a source may give nothing from before it was joined. */
    function gone({ hole, since: seen }, t, from) {
      let oldest = edge(hole, seen, t);
      if (from && from.run === hole.run) oldest = Math.max(oldest, from.first);
      if (from && from.run > hole.run) oldest = Infinity;
      return Math.min(hole.count, Math.max(0, oldest - hole.first));
    }
    function look() {
      const t = now();
      // a question nobody answers holds up neither the next one nor the end of the recording
      if (asking && t - asking.since > PATIENCE_MS) { giveUp(); rest = t + 1000; }
      if (ending && t > Math.min(ending.until, ending.most)) {
        giveUp();
        line.splice(0, line.length, ...line.flatMap((it) => (it.hole ? missed(it.hole, it.hole.count) : [it])));
        if (ending.tail) unknown(ending.tail);
      }
      // where no live block comes that would tell the end, the radio is asked; if it does not say, the holes are next
      const tail = again && ending && ending.tail;
      const askNow = () => tail && !asking && t >= rest && Math.max(t - came.now, t - ending.since) > FLOWS_MS;
      if (askNow() && !tail.asked) { tail.asked = true; askEnd(tail, t); }
      const from = again && again.from ? again.from() : undefined;
      let at = first();
      for (; at >= 0 && line[at] !== asking?.it; at = first()) {
        const it = line[at];
        const n = gone(it, t, from);
        const ready = !asking && t >= rest && from !== null && calm(t);
        if (n < it.hole.count && !ready) break;
        const lost = n ? missed(it.hole, n) : [];
        if (n) line.splice(at, 1, ...lost, ...(n < it.hole.count ? [{ ...it, hole: { ...it.hole, first: it.hole.first + n, count: it.hole.count - n } }] : []));
        if (n < it.hole.count) { ask(line[at + lost.length], t); break; }
      }
      if (at < 0 && askNow()) askEnd(tail, t);
      flush();
    }
    /** One question. What it says is nothing where nobody answered, or somebody nonsense, and undefined where it was given up. */
    async function question(it, t, piece, read) {
      const mine = { it, since: t, off: new AbortController() };
      asking = mine;
      let said = null;
      try { said = read(await again({ run: piece.run, first: piece.first, count: piece.count }, { signal: mine.off.signal })); } catch (_) { /* the way to the radio is gone, and may come back */ }
      if (asking !== mine) return undefined;
      asking = null;
      if (said) {
        trip = now() - t;
        quick = Math.min(quick, trip);
        // twice as much while the line takes it easily, as far as `most` lets it; a full line would hold up the live sound
        size = lostAt >= t ? PIECE : trip > 2 * quick + SLOW_MS ? Math.max(PIECE, Math.floor(size / 2)) : Math.min(PIECE_MOST, 2 * size);
      } else { rest = now() + 1000; size = PIECE; }
      return said;
    }
    async function ask(it, t) {
      size = Math.min(size, most(it, t));
      const { tail } = it.hole;
      const piece = { ...it.hole, count: Math.min(size, it.hole.count) };
      const said = await question(it, t, piece, (blocks) => {
        // at the end of a recording the blocks themselves say where it is: at the first sample made after it
        const late = tail ? blocks.filter((b) => b.head.run === piece.run && before(b.head, tail.until) < b.head.count) : [];
        const cut = Math.min(Infinity, ...late.map((b) => b.head.first + before(b.head, tail.until)));
        const parts = [];
        let at = piece.first;
        for (const p of filled({ ...piece, count: Math.max(0, Math.min(piece.count, cut - piece.first)) }, blocks)) {
          if (p.lost) { parts.push(...missed({ ...piece, first: at }, p.lost)); at += p.lost; continue; }
          parts.push({ data: floats(p.samples).slice(p.from * channels, p.to * channels) });
          at += p.to - p.from;
        }
        return { any: blocks.some((b) => b.head.count), parts, ends: cut < Infinity };
      });
      if (said) {
        if (ending && said.any) ending.until = now() + PATIENCE_MS;
        const left = said.ends ? 0 : it.hole.count - piece.count;
        if (left) said.parts.push({ hole: { ...it.hole, first: it.hole.first + piece.count, count: left }, since: it.since });
        line.splice(line.indexOf(it), 1, ...said.parts);
      }
      if (said !== undefined) look();
    }
    /** What a recording lacks at its end, as far as the clock knows: nobody said that it lacks nothing. */
    function unknown(tail) { unproven = true; ending.tail = null; line.push({ lost: tail.count, about: true }); }
    /** The samples behind `tail.after` up to the number `to`, as far as they were made by the end of the recording. */
    function behind(tail, to) {
      const from = endOf(tail.after);
      // the clock of the radio cuts to the sample, so more is asked for than the clock here reckons; without one it has to do
      const count = Math.min(to - from, tail.count + (tail.until ? samples(SPARE_MS) : 0));
      return { hole: { run: tail.after.run, first: from, count, tail: { until: tail.until || Infinity, limit: from + tail.count } }, since: now() };
    }
    /** The recording ended and no block comes: the radio says how far its numbers are, so whether it made any meanwhile. */
    async function askEnd(tail, t) {
      const said = await question(tail, t, { run: tail.after.run, first: endOf(tail.after), count: 1 }, (blocks) => blocks.findLast((b) => !b.head.count)?.head || {});
      if (said && ending.tail === tail) {
        ending.tail = null;
        if (said.run === undefined) unknown(tail);
        else if (said.run !== tail.after.run) line.push({ lost: tail.count, about: true });
        else {
          if (said.first > endOf(tail.after)) line.push(behind(tail, said.first));
          // it had not come to the end of the recording when it said so: what it was making then is not in its numbers
          const more = tail.until && said.at ? samples(tail.until - said.at / 1000) : 0;
          if (more > 0) {
            ending.tail = { ...tail, after: { ...tail.after, first: Math.max(said.first, endOf(tail.after)), count: 0, at: said.at }, count: Math.min(more, tail.count) };
            rest = now() + LOOK_MS;
          }
        }
      }
      if (said !== undefined) look();
    }
    /** A block that came after the recording ended: its number says what was lost before it, and its time what of it was
     *  made by then. The first one made later settles the end. */
    function endWith(f32, head) {
      const { tail } = ending;
      const s = follows(tail.after, head);
      if (!s.about && endOf(head) <= endOf(tail.after)) return; // it came twice and proves nothing
      if (asking && asking.it === tail) giveUp();
      const mine = tail.until ? before(head, tail.until) : 0;
      const gap = mine ? s.gap : Math.min(s.gap, tail.count);
      if (s.about || (gap && !again)) line.push({ lost: Math.min(gap, tail.count), about: s.about || !mine });
      else if (gap) line.push(mine ? { hole: { run: head.run, first: endOf(tail.after), count: gap }, since: now() } : behind(tail, head.first));
      if (mine > s.had) line.push({ data: f32.slice(s.had * channels, mine * channels) });
      const count = tail.count - gap - Math.max(0, mine - s.had);
      ending.tail = mine === head.count && count > 0 ? { ...tail, after: head, count } : null;
      look();
    }
    /** How `head` follows `from`. Numbers that go back while the clock goes on are another run under the same name: a
     *  radio that was started again. What came twice is as old as it was. */
    function follows(from, head) {
      const anew = head.run && same(from, head) && endOf(head) <= endOf(from) && head.at > from.at;
      return step(anew ? { ...from, run: -1 } : from, head, rate);
    }

    return {
      take(f32, head) {
        if (closed) return;
        const t = now();
        const passed = since(came);
        came = clocks();
        if (head && late(head, t)) strained(t);
        if (ending) { // the recording is over; only whether the line is calm is still read
          if (head && last && step(last, head, rate).gap) strained(t);
          if (head) last = head;
          if (ending.tail && head) endWith(f32, head);
          return;
        }
        let data = f32;
        let anew = !last;
        spare += (passed * rate) / 1000;
        if (!head || !head.run) known = false;
        if (head && last) {
          const s = follows(last, head);
          anew = s.about;
          // no more can be missing than time has passed here; before the first block only what the recording itself lacks
          // and many blocks that claim a little each may not claim more together either
          const most = Math.min(samples(passed + (any ? SPARE_MS : 0)), Math.round(spare));
          let gap = Math.min(s.gap, most);
          let about = s.about || (any && gap < s.gap);
          if (s.about && !gap) { // the radio's clock says nothing, or was set: the time that passed here does
            const quiet = Math.min(samples(passed) - head.count, most);
            gap = quiet >= samples(HEARD_MS) ? quiet : 0;
          }
          spare -= gap;
          if (gap || about) {
            strained(t);
            line.push(again && !about && head.run ? { hole: { run: head.run, first: head.first - gap, count: gap }, since: t } : { lost: gap, about });
          }
          if (s.had) data = f32.subarray(s.had * channels);
        }
        // a radio a little quicker than this clock uses up no more than the time beyond what is spare
        const slack = samples(SPARE_MS);
        spare = any ? Math.max(Math.min(spare, slack), spare - f32.length / channels) : slack;
        any = true;
        if (head && (anew || endOf(head) > endOf(last))) last = head;
        // the player goes on with the block: what waits is a copy of its own
        if (data.length) line.push({ data: line.length ? data.slice() : data });
        flush();
      },
      quiet() { const ms = any && !ending ? since(came) : 0; return ms > QUIET_MS ? ms / 1000 : 0; },
      /** Resolves once nothing is on its way any more: at the latest after `most` ms, or when no piece came for a while. */
      finish(most = KEPT_MS) {
        const t = now();
        const idle = any ? since(came) : 0;
        let tail = null;
        if (!last || !last.run) { // it has no numbers: only an end of silence is told
          if (idle > SPARE_MS) line.push({ lost: samples(idle), about: true });
        } else if (any) {
          // a block that came late says that more is on its way than the time since it came
          const took = last.at ? t - last.at / 1000 - Math.min(lag.best, lag.before) : idle;
          const ms = Math.max(idle, Math.min(took, idle + SPARE_MS));
          unproven = took - idle > SPARE_MS;
          if (samples(ms)) tail = { after: last, count: samples(ms), until: last.at && last.at / 1000 + ms, asked: false };
        }
        return new Promise((resolve) => {
          ending = { resolve, since: t, until: t + (again ? PATIENCE_MS : GONE_MS), most: t + most, tail };
          look();
        });
      },
      told() {
        const count = (of) => line.reduce((n, it) => n + of(it), 0);
        const long = (n) => (tooLong(n) ? 0 : n);
        return { frames: frames + count((it) => (it.hole ? owed(it.hole) : it.data ? it.data.length / channels : long(it.lost))),
          gaps: gaps.map((x) => ({ ...x })), waiting: count((it) => (it.hole ? owed(it.hole) : 0)), known,
          ...(more.gaps && { more: { ...more } }), ...(closed && unproven && { end: 'unknown' }) };
      },
    };
  }

  g.WaveglassWhole = Object.assign(whole, { HEAD, MEDIA, PIECE, PIECE_MOST, KEPT_MS, PATIENCE_MS, LONG_S, GAPS, answer, headOf, parser, step, filled, numbers, factory: wholeOf });
}
wholeOf(globalThis);
})();
