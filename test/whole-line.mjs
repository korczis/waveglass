// A radio and a bad line for the tests of a recording (test/whole.test.mjs), both by one clock that the test turns and
// both out of one seed: what is lost, late, doubled, how long the line is dead, when the radio settles, when it loses
// samples itself or is started again, and what comes of a question.
export function dice(seed) {
  let x = (seed * 2654435761 + 1) >>> 0;
  const next = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 2 ** 32; };
  next(); next();
  return Object.assign(next, { from: (a, b) => a + next() * (b - a) });
}

/** One sample of the radio, told by its run and number: never silence, and no two within a minute alike. */
export function made(run, first, count) {
  const out = new Uint8Array(count * 4);
  const v = new DataView(out.buffer);
  for (let i = 0; i < count; i++) { v.setInt16(4 * i, 1 + (((first + i) * 7 + run * 3) % 32000), true); v.setInt16(4 * i + 2, -1 - (Math.floor((first + i) / 32000) % 32000), true); }
  return out;
}

/**
 * A radio that makes 20 ms of sound every 20 ms and keeps the last `kept` samples; what it sends reaches `take` as the
 * line lets it. `tick()` turns the clock by 20 ms. `log` is every sample made, in order: [run, number], and `at` when.
 */
export function line({ seed, take, rate = 48000, kept = 60 * 48000, loss = 0.02, row = 3, delay = [20, 60], twice = 0, dead = [], settles = [], loses = [], silent = 0 }) {
  const roll = dice(seed);
  const world = { ms: 0, blocks: [], way: [], run: 1000, next: 0, asked: 0 };
  const N = rate / 50;
  const within = (spans) => spans.some(([from, to]) => world.ms >= from && world.ms < to);
  let losing = false;
  let after = 0; // what was sent comes in its order
  const send = (it) => { after = Math.max(after, world.ms + roll.from(...delay)); world.way.push({ at: after, ...it }); };
  world.tick = () => {
    world.ms += 20;
    if (loses.includes(world.ms)) { world.run += 1; world.next = 0; } // the device lost samples: nobody says how many
    if (!within(settles) && !within(loses.map((t) => [t - 200, t]))) {
      const block = { head: { run: world.run, count: N, first: world.next, at: (1e9 + world.ms) * 1000 }, made: world.ms };
      world.next += N;
      world.blocks.push(block);
      losing = roll() < (losing ? 1 - 1 / row : loss / row / (1 - loss));
      if (!losing && !within(dead)) { send({ block }); if (roll() < twice) send({ block }); }
    }
    for (const it of world.way.splice(0)) {
      if (it.at > world.ms) { world.way.push(it); continue; }
      if (it.answer) it.answer(); else take(int(made(it.block.head.run, it.block.head.first, N)), it.block.head);
    }
  };
  /** The radio's answer to a question, or none at all. */
  world.again = (piece) => new Promise((yes, no) => {
    world.asked += piece.count;
    if (within(dead)) { if (roll() < 0.5) no(new Error('the connection ended')); return; }
    if (roll() < silent) return;
    const mine = world.blocks.slice(-Math.ceil(kept / N)).filter(({ head: h }) => h.run === piece.run && h.first < piece.first + piece.count && h.first + h.count > piece.first);
    const cut = mine.map(({ head: h }) => { const from = Math.max(h.first, piece.first); const count = Math.min(h.first + h.count, piece.first + piece.count) - from; return { head: { ...h, first: from, count, at: h.at - ((h.first + h.count - from - count) * 1e6) / rate }, samples: made(h.run, from, count) }; });
    const now = { head: { run: world.run, count: 0, first: world.next, at: (1e9 + world.ms) * 1000 }, samples: new Uint8Array(0) };
    world.way.push({ at: world.ms + roll.from(...delay) * 2, answer: () => (within(dead) ? null : yes([...cut, now])) });
  });
  return world;
}
/** Blocks as the recorder writes them. */
export function floating(blocks) {
  const N = blocks[0].head.count * 2;
  const out = new Float32Array(blocks.length * N);
  blocks.forEach(({ head: h }, i) => out.set(int(made(h.run, h.first, h.count)), i * N));
  return out;
}
const int = (bytes) => { const v = new DataView(bytes.buffer); const out = new Float32Array(bytes.length / 2); for (let i = 0; i < out.length; i++) out[i] = v.getInt16(2 * i, true) / 32768; return out; };
