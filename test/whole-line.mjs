// A radio and a bad line for the tests of a recording (test/whole.test.mjs), both by one clock that the test turns and
// both out of one seed: what is lost, late, doubled or out of its order, how long the line is dead, when the radio is
// retuned, loses samples itself, is started again or is connected anew, and what comes of a question. It knows every
// sample that was made, so it can tell what a recording lacks whatever that says of itself.
export function dice(seed) {
  let x = (seed * 2654435761 + 1) >>> 0;
  const next = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 2 ** 32; };
  next(); next();
  return Object.assign(next, { from: (a, b) => a + next() * (b - a) });
}

/** One sample of the radio, told by which life of it made it and its number: never silence, and no two within a minute alike. */
export function made(life, first, count) {
  const out = new Uint8Array(count * 4);
  const v = new DataView(out.buffer);
  for (let i = 0; i < count; i++) { v.setInt16(4 * i, 1 + (((first + i) * 7 + life * 3) % 32000), true); v.setInt16(4 * i + 2, -1 - ((Math.floor((first + i) / 32000) + life * 101) % 32000), true); }
  return out;
}

/**
 * A radio that makes 20 ms of sound every 20 ms and keeps the last `kept` samples; what it sends reaches `take` as the
 * line lets it. `tick()` turns the clock by 20 ms. `blocks` is every block made, in order, with the `life` it is of.
 * `settles`: spans of a retune, in which no sound is made and behind which another run begins. `loses`: times at which the
 * device lost samples. `restarts`: times at which the radio is started again and counts from 0 under the same name,
 * where it has run for longer than two seconds: no radio does that (native/radio/engine.rs names each run by its
 * microsecond), and the page tells a sooner one only by numbers that go back.
 * `joins`: times at which the connection is another one. `mixed`: how often a block is overtaken. `late`: how much
 * later than it was made the radio says a block was.
 */
export function line({ seed, take, rate = 48000, kept = 60 * 48000, loss = 0.02, row = 3, delay = [20, 60], twice = 0, dead = [], settles = [], loses = [], silent = 0, restarts = [], joins = [], mixed = 0, late = 0 }) {
  const roll = dice(seed);
  const world = { ms: 0, blocks: [], way: [], run: 1000, life: 0, began: 0, next: 0, asked: 0, stream: 1 };
  const N = rate / 50;
  const within = (spans) => spans.some(([from, to]) => world.ms >= from && world.ms < to);
  const another = (run) => { world.run = run; world.life += 1; world.began = world.ms; world.next = 0; };
  let losing = false;
  let after = 0; // what was sent comes in its order
  let said = 0; // and the clock of the radio does not go back
  const send = (it) => {
    after = Math.max(after, world.ms + roll.from(...delay));
    world.way.push({ at: mixed && roll() < mixed ? after + 60 : after, stream: world.stream, ...it });
  };
  world.tick = () => {
    world.ms += 20;
    if (loses.includes(world.ms) || settles.some(([, to]) => to === world.ms)) another(world.run + 1);
    if (restarts.includes(world.ms) && world.ms - world.began > 2200) another(world.run);
    if (joins.includes(world.ms)) { world.stream += 1; world.way = world.way.filter((it) => it.answer); }
    if (!within(settles) && !within([...loses, ...restarts].map((t) => [t - 200, t]))) {
      said = Math.max(said, world.ms + (late && roll.from(0, late)));
      const block = { head: { run: world.run, count: N, first: world.next, at: (1e9 + said) * 1000 }, made: world.ms, life: world.life };
      world.next += N;
      world.blocks.push(block);
      losing = roll() < (losing ? 1 - 1 / row : loss / row / (1 - loss));
      if (!losing && !within(dead)) { send({ block }); if (roll() < twice) send({ block }); }
    }
    for (const it of world.way.splice(0)) {
      if (it.at > world.ms) { world.way.push(it); continue; }
      if (it.answer) it.answer(); else take(int(made(it.block.life, it.block.head.first, N)), { ...it.block.head, stream: it.stream });
    }
  };
  /** The radio's answer to a question, or none at all. */
  world.again = (piece) => new Promise((yes, no) => {
    world.asked += piece.count;
    if (within(dead)) { if (roll() < 0.5) no(new Error('the connection ended')); return; }
    if (roll() < silent) return;
    const way = () => roll.from(...delay);
    // the radio answers when the question is there, and the page has it as much later
    world.way.push({ at: world.ms + way(), answer: () => {
      const mine = world.blocks.slice(-Math.ceil(kept / N)).filter(({ head: h }) => h.run === piece.run && h.first < piece.first + piece.count && h.first + h.count > piece.first);
      const cut = mine.map(({ head: h, life }) => { const from = Math.max(h.first, piece.first); const count = Math.min(h.first + h.count, piece.first + piece.count) - from; return { head: { ...h, first: from, count, at: h.at - ((h.first + h.count - from - count) * 1e6) / rate }, samples: made(life, from, count) }; });
      const now = { head: { run: world.run, count: 0, first: world.next, at: (1e9 + Math.max(said, world.ms)) * 1000 }, samples: new Uint8Array(0) };
      world.way.push({ at: world.ms + way(), answer: () => (within(dead) ? null : yes([...cut, now])) });
    } });
  });
  return world;
}
/** Blocks as the recorder writes them. */
export function floating(blocks) {
  const N = blocks[0].head.count * 2;
  const out = new Float32Array(blocks.length * N);
  blocks.forEach(({ head: h, life }, i) => out.set(int(made(life, h.first, h.count)), i * N));
  return out;
}
const int = (bytes) => { const v = new DataView(bytes.buffer); const out = new Float32Array(bytes.length / 2); for (let i = 0; i < out.length; i++) out[i] = v.getInt16(2 * i, true) / 32768; return out; };
