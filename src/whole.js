// A recording that is whole, or says where it is not. A block of sound says which samples it holds (the head of
// native/core/sound.rs: run, count, first, at), so a piece that the line dropped is known by its number, asked of
// the radio again while the radio still has it, and put where it belongs. What the radio no longer has is silence of
// the right length and is counted. Another run of the numbers (the radio was retuned or started again) or another
// connection begins another part, with an account of its own.
//
//   const whole = WaveglassWhole({ rate, channels, write, again, after })
//   whole.take(f32, head)     each block of the source as it came; no head: nobody knows what is missing
//   whole.quiet()             for how many seconds nothing has come, once that is longer than a second
//   await whole.finish(ms)    what is on its way is waited for, `ms` by the wall clock at the most; then
//   whole.told()              { frames, gaps, waiting, known, parts, exact }, and of a gap { at, frames, about, left, part }:
//                             `about` it was reckoned and not counted, and with 0 frames nobody knows how long it is;
//                             `left` it is too long to be written as silence; `part` another part begins behind it. `more`
//                             sums up the gaps past the first 10000; `end` is 'unknown' where nobody confirmed the end, and
//                             `doubt` stands where the radio's clock did not bear its numbers out
//
// `exact` is one verdict, audit(), over what was counted as the file was written: one part, each sample the next one by
// its number, no gap, and the last of them no earlier than the number at which the radio stood when it was asked at the
// end. That question is put after finish() began, so its number lies behind everything made by then: no clock is asked.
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
  const MEDIA = 'application/vnd.waveglass.numbered-2';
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
  const SPARE_MS = 2000;      // how much later than its time a block may come, and all the silence beyond the time that passed;
                              // and how far the radio's clock may run from its numbers before they are another run's
  const RESTART_MS = 130;     // no radio is started again in less: time that its numbers do not account for, but for its first block
  const HELD = 90;            // seconds of sound that wait behind a hole at the most: a radio keeps one minute
  const ENTRY = 16;           // and what waits costs that many samples more, however short it is
  const LOOK_MS = 100;
  const QUIET_MS = 1000;      // so long without a block is told
  const HEARD_MS = 20;        // less than that is no reckoning
  const LONG_S = 600;         // a longer gap is told and not written
  const AT_ONCE_S = 10;       // silence written in one go: the page is not held up
  const GAPS = 10000;         // gaps told one by one: a recording has no end of its own, and a bad line makes many a minute
  let streams = 0;            // each stream is another connection, and one without numbers of its own counts from 0 on it

  /** The head a block begins with; null for what is none. */
  function headOf(bytes, at = 0) {
    if (bytes.length - at < HEAD) return null;
    const v = new DataView(bytes.buffer, bytes.byteOffset + at, HEAD);
    const long = (i) => v.getUint32(i, true) + v.getUint32(i + 4, true) * 2 ** 32;
    const head = { run: long(0), count: v.getUint32(8, true), first: long(12), at: long(20) };
    return head.count <= MOST && exactly(head) ? head : null;
  }
  /** Whether the numbers of a head are those the radio wrote: past 2^53 two of them are one here, and a loss would not be seen. */
  const exactly = (h) => [h.run, h.first, h.first + h.count, h.at].every((x) => Math.abs(x) <= Number.MAX_SAFE_INTEGER);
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
        head.stream = stream;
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
  /** Samples by which the radio's clock went further from `a` to `b` than its numbers. */
  const drift = (a, b, rate) => ((b.at - a.at) * rate) / 1e6 - (endOf(b) - endOf(a));
  /** How far the two may be apart and still count the same life of the radio. A run's name is never given twice: that is the
   *  radio's word, and "Exact" rests on it. This is an extra for programs that break it: one that is started again under the
   *  same name and whose numbers are back where they were has been away for that long at least, and for its start. */
  const alike = (a, b, rate) => Math.abs(drift(a, b, rate)) < Math.min((SPARE_MS * rate) / 1000, (RESTART_MS * rate) / 1000 + endOf(a));
  /** How block `b` follows block `a` in one file. `old`: it came twice, or late, and holds nothing newer. `part`: another
   *  part begins with it, and where `about` is true nobody counted what is between. Numbers that go back, overlap, or
   *  stand still for two seconds while the radio's clock goes on are another run under the same name: a radio that was
   *  started again. What came twice is as old as it was, and so is a block of the run before that was overtaken by the
   *  first ones of this: runs only go up, and it was made earlier, though not by more than a line delays it. `doubt`:
   *  the numbers go on, but the radio's clock does not bear them out, so nobody can tell whether they are still the same. */
  function joint(a, b, rate) {
    const anew = () => ({ ...step({ ...a, run: -1 }, b, rate), part: true });
    if (!same(a, b)) return a.stream === b.stream && b.run && b.run < a.run && b.at <= a.at && a.at - b.at < SPARE_MS * 1000 ? { old: true, gap: 0 } : anew();
    const doubt = a.at && b.at && !alike(a, b, rate) ? { doubt: true } : {};
    if (endOf(b) <= endOf(a)) return b.at > a.at ? anew() : { old: true, gap: 0, ...doubt };
    const other = a.stream !== b.stream;
    const s = step(a, b, rate);
    return drift(a, b, rate) >= (SPARE_MS * rate) / 1000 || (s.had && !other) ? anew() : { ...s, part: other, ...doubt };
  }
  /** Whether a file holds every sample from its first to the one at which the radio said that the recording ends. `a` is
   *  what was counted as it was written: `next` is the number after its last sample, `end` what the radio confirmed
   *  (proofs/Waveglass/Whole.lean). What is not known is not proven. */
  const audit = ({ known, parts, gaps, torn, run, next, end }) => known && parts === 1 && !gaps && !torn && !!end && end.run === run && next >= end.first;
  /** What is told of a recording, summed up for whoever puts it into words. */
  function sum({ gaps, more = { gaps: 0, frames: 0, open: 0, left: 0 } }) {
    const out = { gaps: more.gaps, lost: more.frames, open: more.open, left: more.left, joins: 0, between: 0 };
    for (const x of gaps) {
      if (x.part) { out.joins += 1; out.between += x.frames; } else { out.gaps += 1; out.lost += x.frames; out.open += x.frames ? 0 : 1; }
      if (x.left) out.left += x.frames;
    }
    return out;
  }
  /** The numbers a page gives where it makes the sound itself, from the numbers of what it makes it of. */
  function numbers(rate) {
    let run = 0;
    let stream = (streams += 1);
    let next = 0;
    let part = 0;
    const here = () => ({ run, count: 0, first: next, at: Date.now() * 1000, stream });
    return {
      /** `samples` of the source, which has `from` a second, went by and no sound was made of them. */
      pass(samples, from) { const owed = part + samples * rate; next += Math.floor(owed / from); part = owed % from; },
      /** Something was lost and nobody counted it; 0 where the source gives no numbers. */
      again(numbered = true) { run = numbered ? Math.max(run + 1, Date.now() * 1000) : 0; stream = (streams += 1); next = 0; part = 0; },
      /** What it is made of comes over another connection: the numbers go on. */
      apart() { stream = (streams += 1); },
      /** Where the numbers stand: a head of no samples. */
      here,
      head(count) { const head = { ...here(), count }; next += count; return head; },
    };
  }

  function whole({ rate, channels, write, again = null, after = null, now = () => performance.now(), wall = () => Date.now(),
    every = (fn) => { const t = setInterval(fn, LOOK_MS); return () => clearInterval(t); } }) {
    const samples = (ms) => Math.floor((ms * rate) / 1000);
    const clocks = () => ({ now: now(), wall: wall() });
    // a computer that slept stops one of the two clocks
    const since = (from) => Math.max(now() - from.now, wall() - from.wall);
    // what waits behind a hole, in order: { data, run, first, count } | { hole, seen, by } | { lost, first, about, join }.
    // A hole is { run, first, count, about, join }: `about` its length was reckoned, `join` another part begins behind
    // it; `by` is the head before it. `tail` on any: it came after the end was asked for
    let line = [];
    const gaps = [];
    const more = { gaps: 0, frames: 0, open: 0, left: 0 }; // those past the first GAPS: how many, how long, without a length, too long
    let newest = null;        // the gap of them all that came last
    let frames = 0;           // written
    // counted as it is written, and all that audit() judges. `next`: the number the next sample has to have; NaN nobody
    // knows it, undefined a part begins
    const account = { known: true, parts: 0, gaps: 0, torn: false, run: 0, next: undefined, end: null };
    let hush = 0;             // silence at the end of the file, in one piece
    let held = 0;             // the sound that waits, as weigh() has it, or more
    let doubted = false;      // the numbers may be another life's of the radio: told, and never exact
    let any = false;          // a block came
    let last = after;         // the head of the newest block
    let spare = 0;            // samples that may still be missing: the time that passed, without what came of it
    let came = clocks();      // when it came, and before it when the recording began
    let lostAt = -Infinity;   // when a hole was seen last
    let lag = { best: Infinity, before: Infinity, until: 0 }; // the quickest way of a block, by the two clocks
    let asking = null;        // what is asked for now: { began, off, piece }
    let rest = 0;             // when a piece may be asked for again, after the way to the radio failed
    let trip = 0;             // how long the last piece took
    let quick = Infinity;     // and the quickest
    let size = PIECE;         // samples asked for at a time: more while the line takes them easily
    let ending = null;        // { resolve, began, moved, most, from, idle, open, next, left } once the recording ended
    // open: the radio has not said yet where its numbers stand; from: the newest head as it ended, idle ms before that;
    // next: the number behind what came since; left: another part began meanwhile, which is no part of the recording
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
    /** What the format did not take is not in the file, whatever it says to its caller. */
    function put(data) { const was = account.torn; account.torn = true; write(data); account.torn = was; }
    /** `count` more samples of the gap that came last, which is the one that ends here. */
    function grow(gap, count, about) {
      if (gap !== gaps.at(-1)) { more.frames += count; more.left += count * Number(!!gap.left); }
      gap.frames += count; gap.about = gap.about || about;
    }
    /** A gap of `count` samples, and its silence. However many pieces it is given up in, the file holds ten minutes of it
     *  at the most, and the rest is told. */
    function silence(count, { about, join, begun }) {
      const part = !!join && account.parts > 0;
      const room = tooLong(count) || (newest && newest.left && newest.at === frames && !part) ? 0 : Math.min(count, LONG_S * rate - hush);
      account.gaps += 1;
      account.next = about || join ? NaN : account.next + count;
      const goes = (left) => newest && !!newest.left === left && (begun || (!newest.part && !part)) && newest.at + (left ? 0 : newest.frames) === frames;
      if (room || !count) {
        if (goes(false)) grow(newest, room, about); else mark({ at: frames, frames: room, about, ...(part && { part }) });
        for (let left = room; left > 0; left -= rate) put(new Float32Array(Math.min(left, rate) * channels));
        frames += room; hush += room;
      }
      if (room === count) return room;
      if (goes(true)) grow(newest, count - room, about); else mark({ at: frames, frames: count - room, about, left: true, ...(part && !room && { part }) });
      return room;
    }
    function sound({ data, run, first, count }) {
      if (account.next === undefined) account.parts += 1;
      else if (run && account.next !== first && !Number.isNaN(account.next)) account.torn = true;
      put(data);
      frames += count; hush = 0;
      account.run = run;
      account.next = run ? first + count : NaN;
    }
    const weigh = (it) => (it.data ? it.count : 0) + ENTRY;
    /** What waits has one bound, whoever sends it and whatever its numbers say: past it the oldest holes are written off,
     *  until half of it is free again, and an end that nobody confirmed is waited for no longer. */
    function bound() {
      const most = HELD * rate;
      if (held <= most) return;
      if (ending && ending.open) { giveUp(); ends(reckoned(ending)); }
      let waits = line.reduce((n, it) => n + weigh(it), 0);
      line = line.map((it) => { const off = it.hole && waits > most / 2; waits -= weigh(it); return off ? gone(it, it.hole.count) : it; });
    }
    function flush() {
      // once the recording is over there is nothing that could be held up
      let room = ending ? Infinity : AT_ONCE_S * rate;
      let i = 0;
      while (i < line.length && !line[i].hole && room > 0 && !(line[i].tail && ending.open)) {
        const it = line[i];
        if (it.data) { sound(it); held -= weigh(it); i += 1; continue; }
        const n = tooLong(it.lost) ? it.lost : Math.min(it.lost, room);
        room -= silence(n, it);
        if (n < it.lost) { it.lost -= n; it.begun = true; continue; }
        if (it.join) account.next = undefined; // another part begins behind it
        i += 1;
      }
      if (i) line = line.slice(i);
      if (line.length || (ending && ending.open)) { stop = stop || every(look); return; }
      if (stop) { stop(); stop = null; }
      if (ending) { closed = true; giveUp(); ending.resolve(); }
    }
    /** The question under way is called off: nobody waits for its answer. */
    function giveUp() { const was = asking; asking = null; if (was) was.off.abort(); }
    const gone = ({ hole, tail }, count) => ({ lost: count, first: hole.first, about: !!hole.about, join: !!hole.join, tail });
    /** What fills the samples of `run` from `from` to `to`, as far as they are still missing. `at` is when
     *  they were made; `near`: the line is in order, and nothing far back is looked for. */
    function patch(run, from, to, at, make, near = false) {
      for (let i = line.length - 1; i >= 0; i--) {
        const it = line[i];
        if (near && it.data && it.run === run && it.first + it.count <= from) return;
        const { hole } = it;
        if (!hole || hole.run !== run) continue;
        const a = Math.max(from, hole.first);
        const b = Math.min(to, endOf(hole));
        // a radio started again under the same name has other samples of these numbers: their time says so
        if (a >= b || (at && !alike(it.by, { first: to, count: 0, at }, rate))) continue;
        const parts = [{ ...make(a, b, it), tail: it.tail }];
        if (parts[0].data) held += weigh(parts[0]);
        if (a > hole.first) parts.unshift({ ...it, hole: { ...hole, count: a - hole.first, join: false } });
        if (b < endOf(hole)) parts.push({ ...it, hole: { ...hole, first: b, count: endOf(hole) - b } });
        else if (hole.join && !parts.at(-1).join) parts.push({ lost: 0, about: true, join: true, tail: it.tail });
        line.splice(i, 1, ...parts);
      }
    }
    const fill = (head, f32, near) => patch(head.run, head.first, endOf(head), head.at, (a, b) => ({ data: f32.slice((a - head.first) * channels, (b - head.first) * channels), run: head.run, first: a, count: b - a }), near);
    /** Whether a piece would hold up no live sound. */
    function calm(t) {
      const idle = t - came.now;
      // a line that never is calm carries small pieces all the same, and once the recording is over they are for the file
      return (t - lostAt >= CALM_MS || (ending && since(ending.began) >= FILE_MS)) && (idle <= FLOWS_MS || idle >= GONE_MS);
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
    function edge({ hole, seen }, t) {
      const idle = t - came.now;
      const to = last.run === hole.run ? endOf(last) + (idle > FLOWS_MS ? samples(idle) : 0) : endOf(hole) + samples(t - seen);
      return to + samples(trip - KEPT_MS);
    }
    /** The most to ask for now: all that is owed is to be here in half the time that the radio keeps the oldest of it, or
     *  that a recording which ended waits. So little is asked for in small pieces and much in larger ones. */
    function most(it, t) {
      if (t - came.now >= GONE_MS) return PIECE_MOST;
      const left = Math.min(it.hole.first - edge(it, t), ending ? samples(ending.most - since(ending.began)) : Infinity);
      const all = line.reduce((n, x) => n + (x.hole ? x.hole.count : 0), 0);
      return Math.min(PIECE_MOST, Math.max(PIECE, Math.ceil((2 * all * samples(trip)) / Math.max(1, left))));
    }
    /** How many samples at the beginning of a hole nobody can give by the time they could come: the radio keeps its
     *  newest minute, and a source may give nothing from before it was joined. */
    function past(it, t, from) {
      const { hole } = it;
      // its answer is on the way, and says what the radio still had: that is waited for, and no longer than PATIENCE_MS
      if (asking && asking.piece.run === hole.run && asking.piece.first < endOf(hole) && endOf(asking.piece) > hole.first) return 0;
      if (since(it.saw) > KEPT_MS) return hole.count; // by the clock here, whatever came since and whatever its numbers are
      let oldest = edge(it, t);
      if (from && from.run === hole.run) oldest = Math.max(oldest, from.first);
      if (from && from.run > hole.run) oldest = Infinity;
      const n = Math.min(hole.count, Math.max(0, oldest - hole.first));
      return n && hole.join ? hole.count : n; // how long it is was reckoned: there is nothing to keep to the sample
    }
    /** Gives up what nobody can give any more, in one go, up to the first hole that can still be filled. */
    function sweep(t) {
      const from = again && again.from ? again.from() : undefined;
      const out = [];
      let i = 0;
      for (; i < line.length; i++) {
        const it = line[i];
        const n = it.hole ? past(it, t, from) : 0;
        if (!it.hole) { out.push(it); continue; }
        if (n) out.push(gone(it, n));
        if (n === it.hole.count) continue;
        out.push(n ? { ...it, hole: { ...it.hole, first: it.hole.first + n, count: it.hole.count - n } } : it);
        i += 1;
        break;
      }
      line = out.concat(line.slice(i));
      return from !== null;
    }
    function look() {
      const t = now();
      // a question nobody answers holds up neither the next one nor the end of the recording
      if (asking && since(asking.began) > PATIENCE_MS) { giveUp(); rest = t + 1000; }
      if (ending && (since(ending.began) > ending.most || since(ending.moved) > PATIENCE_MS)) {
        giveUp();
        if (ending.open) ends(reckoned(ending));
        line = line.map((it) => (it.hole ? gone(it, it.hole.count) : it));
      } else if (ending && ending.open) {
        if (!asking && t >= rest) askEnd(t); // where the end is comes first, and holds up little
      } else if (line.length) {
        const there = sweep(t);
        const it = line.find((x) => x.hole);
        if (it && there && !asking && t >= rest && calm(t)) ask(it, t);
      }
      flush();
    }
    /** One question. What it says is nothing where nobody answered, or somebody nonsense, and undefined where it was given up. */
    async function question(t, piece, read) {
      const mine = { began: clocks(), off: new AbortController(), piece };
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
      const piece = { ...it.hole, count: Math.min(size, it.hole.count) };
      const said = await question(t, piece, (blocks) => ({ any: blocks.some((b) => b.head.count), blocks: blocks.map((b) => ({ head: b.head, data: floats(b.samples) })) }));
      if (said) {
        if (ending && said.any) ending.moved = clocks();
        for (const b of said.blocks) if (b.head.run === piece.run) fill(b.head, b.data);
        // what is missing now is missing for good; of a hole nobody counted, all behind the first sample that is not there
        patch(piece.run, piece.first, endOf(piece), 0, (a, b, x) => gone({ hole: { ...x.hole, join: b === endOf(x.hole) && x.hole.join } }, b - a));
      }
      if (said !== undefined) look();
    }
    /** Where the recording ends: at the sample of number `to`, which the radio `confirmed` or not. */
    function ends(to, confirmed = false) {
      const { from, next } = ending;
      ending.open = false;
      const keep = [];
      for (const it of line) {
        if (!it.tail) { keep.push(it); continue; }
        const left = to - (it.hole || it).first;
        if (left <= 0) continue;
        if (it.hole) keep.push({ ...it, hole: { ...it.hole, count: Math.min(it.hole.count, left) } });
        else if (it.data) keep.push({ ...it, count: Math.min(it.count, left), data: it.data.subarray(0, left * channels) });
        else keep.push({ ...it, lost: Math.min(it.lost, left) });
      }
      line = keep;
      // whom nobody can be asked for it, it is lost
      if (next < to && again) line.push({ hole: { run: from.run, first: next, count: to - next, about: !confirmed }, seen: now(), saw: clocks(), by: from });
      else if (next < to) line.push({ lost: to - next, first: next, about: !confirmed });
      if (confirmed) account.end = { run: from.run, first: to };
    }
    /** And where it ends by the clock here: with what came, and the time in which nothing came counts as missing. */
    const reckoned = ({ from, idle }) => endOf(from) + (idle > FLOWS_MS ? samples(idle) : 0);
    /** The recording ended: the radio says at which number it stands. Asked after the end, it is behind all that was made by then. */
    async function askEnd(t) {
      const { from, idle } = ending;
      const begins = endOf(from);
      const said = await question(t, { run: from.run, first: begins, count: PIECE }, (blocks) => ({ stands: blocks.findLast((b) => !b.head.count)?.head || {},
        blocks: blocks.filter((b) => b.head.count && b.head.run === from.run && alike(from, b.head, rate)).map((b) => ({ head: b.head, data: floats(b.samples) })) }));
      if (said) {
        ending.moved = clocks();
        const { stands } = said;
        // no more can have been made than time has passed; and where the answer took long, the recording does not go on for it
        const room = begins + samples(idle + SPARE_MS);
        // the number counts where it is of the very life of the radio whose samples are in the file: none that was seen to
        // begin meanwhile, and none whose clock says that it began
        const its = !ending.left && stands.run === from.run && exactly(stands) && stands.at >= from.at && alike(from, stands, rate);
        if (its && stands.first >= begins && stands.first <= room) ends(stands.first, true);
        else ends(Math.min(room, said.blocks.reduce((n, b) => Math.max(n, endOf(b.head)), reckoned(ending))));
        for (const b of said.blocks) fill(b.head, b.data);
      }
      if (said !== undefined) look();
    }

    return {
      take(f32, head) {
        if (closed) return;
        const t = now();
        const passed = since(came);
        came = clocks();
        if (head && late(head, t)) strained(t);
        const s = head && last && joint(last, head, rate);
        if (s && s.doubt) { doubted = true; account.torn = true; }
        if (ending && !ending.open && !s) return;
        if (s && (s.old || (ending && (!ending.open || ending.left || s.part)))) {
          // it came twice, or late, or is no part of the recording: it may be what is missing
          if (s.gap) strained(t);
          if (ending && s.part) ending.left = true;
          if (!s.old) last = head;
          if (!s.part) fill(head, f32, true);
          look();
          return;
        }
        spare += (passed * rate) / 1000;
        if (!head || !head.run || !head.at || !exactly(head)) account.known = false;
        let data = f32;
        let first = head ? head.first : 0;
        const tail = !!ending;
        if (s) {
          // no more can be missing than time has passed here; before the first block only what the recording itself lacks
          // and many blocks that claim a little each may not claim more together either
          const room = Math.min(samples(passed + (any ? SPARE_MS : 0)), Math.round(spare));
          let gap = Math.min(s.gap, room);
          let about = s.about || (any && gap < s.gap);
          if (s.about && !gap) { // the radio's clock says nothing, or was set: the time that passed here does
            const quiet = Math.min(samples(passed) - head.count, room);
            gap = quiet >= samples(HEARD_MS) ? quiet : 0;
          }
          spare -= gap;
          if (gap || s.part) {
            strained(t);
            // what the last part lost at its end is asked for as well, and what the radio has none of is the time between
            const join = s.part && s.about;
            const hole = s.about ? { run: last.run, first: endOf(last), count: gap, about, join } : { run: head.run, first: head.first - gap, count: gap };
            if (again && gap && hole.run && (s.about || !about)) line.push({ hole, seen: t, saw: clocks(), by: last, tail });
            else line.push({ lost: gap, first: endOf(last), about, join, tail });
            if (s.part && !s.about) line.push({ lost: 0, about: false, join: true, tail });
          }
          if (s.had) { data = f32.subarray(s.had * channels); first += s.had; }
        }
        // a radio a little quicker than this clock uses up no more than the time beyond what is spare
        const slack = samples(SPARE_MS);
        spare = any ? Math.max(Math.min(spare, slack), spare - f32.length / channels) : slack;
        any = true;
        if (head) { last = head; if (ending) ending.next = endOf(head); }
        // the player goes on with the block: what waits is a copy of its own
        line.push({ data: line.length || tail ? data.slice() : data, run: head ? head.run : 0, first, count: data.length / channels, tail });
        held += weigh(line.at(-1));
        bound();
        flush();
      },
      quiet() { const ms = any && !ending ? since(came) : 0; return ms > QUIET_MS ? ms / 1000 : 0; },
      /** Resolves once nothing is on its way any more: at the latest after `most` ms, or when no piece came for a while. */
      finish(most = KEPT_MS) {
        giveUp();
        const idle = any ? since(came) : 0;
        const numbered = any && last && last.run > 0;
        if (!numbered && idle > SPARE_MS) line.push({ lost: samples(idle), about: true });
        return new Promise((resolve) => {
          ending = { resolve, began: clocks(), moved: clocks(), most, from: last, idle, open: numbered, next: numbered && endOf(last), left: false };
          if (numbered && !again) ends(reckoned(ending));
          look();
        });
      },
      told() {
        const count = (of) => line.reduce((n, it) => n + of(it), 0);
        const long = (n) => (tooLong(n) ? 0 : n);
        return { frames: frames + count((it) => (it.hole ? (it.hole.join ? long(it.hole.count) : it.hole.count) : it.data ? it.count : long(it.lost))),
          gaps: gaps.map((x) => ({ ...x })), waiting: count((it) => (it.hole && !it.hole.join ? it.hole.count : 0)), known: account.known, parts: account.parts,
          exact: closed && audit(account), ...(doubted && { doubt: true }),
          ...(more.gaps && { more: { ...more } }), ...(closed && any && account.known && !account.end && { end: 'unknown' }) };
      },
    };
  }

  g.WaveglassWhole = Object.assign(whole, { HEAD, MEDIA, PIECE, PIECE_MOST, KEPT_MS, PATIENCE_MS, LONG_S, GAPS, answer, headOf, parser, step, joint, audit, sum, numbers, factory: wholeOf });
}
wholeOf(globalThis);
})();
