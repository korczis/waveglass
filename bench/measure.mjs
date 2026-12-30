// How a figure of the page's benchmarks is measured and judged, for all of bench/*.mjs (rule
// project.proven-and-measured): the processor's time of this process, the least of several runs.
//
// Not the clock's: on a busy machine the clock counts the others' work too. On 2026-12-30, at a load of 140 to
// 160, the clock gave src/floor.js in ten runs up to 1.42 of its bound even as the fastest of seven, so measuring
// again would not have helped; the processor's time gave 0.21 of it, and the ten lay within a tenth of each other.
// What is left of a busy machine (a cold cache, a slower core) only ever adds, so the least is nearest to what the
// code costs, and a slower code is slower in every run. What a figure waits for and does not compute is not in it.

/** Nanoseconds of the processor this process has used, all of its threads together. */
const used = () => { const { user, system } = process.cpuUsage(); return (user + system) * 1e3; };

/** What a call of `run` costs in nanoseconds: the least of `runs`, each of `rounds` calls. */
export async function cost(run, { rounds = 1, runs = 7, now = used } = {}) {
  let least = Infinity;
  for (let k = 0; k < runs; k += 1) {
    const t = now();
    for (let i = 0; i < rounds; i += 1) { const p = run(i); if (p) await p; }
    least = Math.min(least, (now() - t) / rounds);
  }
  return least;
}

const UNITS = { ns: [1, 0], ms: [1e6, 2] };
let past = 0;
/** Measures one figure, `name` being its module and what it does, prints its line and holds it to `bound`, in `unit`. */
export async function figure(name, bound, run, { unit = 'ns', ...how } = {}) {
  const [size, digits] = UNITS[unit];
  const took = (await cost(run, how)) / size;
  const holds = took <= bound; // what is no number holds nothing
  if (!holds) past += 1;
  console.log(`${name}: ${took.toFixed(digits)} ${unit} of ${bound}${holds ? '' : '  <- past its bound'}`);
}

/** After the last figure: with --check, one past its bound refuses. */
export function judged() { if (past && process.argv.includes('--check')) process.exit(1); }
