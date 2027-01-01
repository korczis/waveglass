---
id: project.proven-and-measured
version: 1
kind: rule
title: Every module is tested whole, measured by a benchmark and proven in Lean 4
description: The owner's order of 2026-12-25. scripts/proven.mjs refuses a module of src/ or native/ without a test that covers all of it, a benchmark that holds its bounds and a Lean 4 proof; the list of older modules only shrinks.
statement: Give each new module of src/**/*.js and native/**/*.rs an entry in proofs/registry.json with its test (100 % of its lines, branches and functions), its benchmark (a bound for each figure) and its Lean 4 proof, or a written reason why it has nothing to prove; put arithmetic and decisions into such a module rather than into src/app.js; never add an entry to scripts/proven-baseline.json, and remove a module's entry in the change that registers it.
status: active
class: blocking
depends_on: [project.new-code-tested@1]
tags: [testing, coverage, benchmark, lean, quality]
---

# Rationale

On 2026-12-25 the owner required, from then on, 100 % test coverage, benchmarks and Lean 4 proofs, and that this is
enforced, because this is mission-critical software. The same evening showed why: the player
started again with 150 ms in hand on a network that pauses for 500, so one pause was three gaps, and
no test, figure or proof said how deep the audio must stand.

# Required behaviour

- `proofs/registry.json` names for each module its `test`, `bench` and `proof`, or
  `"proof": { "none": "<why>" }` where it computes and decides nothing. A module named twice is refused: JSON
  keeps the last entry, so a join of two branches would drop the other in silence.
- A proof is about the module's own definitions, with no `sorry` and no axiom of its own.
  `proofs/Cases.lean` prints what the proven definitions answer. The gate holds the page's code to it, and
  Rust's own tests read the same answers from files the gate keeps current (`proven.jsonl`), so what has cases
  there cannot be proven as one thing and run as another.
- A benchmark prints a line a figure and refuses one past its bound with `--check`.
- A figure of the page is measured by `bench/measure.mjs` and in no other way: the processor's time of the process,
  not the clock's, the least of several runs, for one call. The clock counts what else the machine does. On
  2026-12-30, at a load of 140 to 160, `src/floor.js` took by the clock up to 1.42 of its bound in ten measurements,
  even as the fastest of seven runs, and commits that never touched it were refused; by the processor's time it took
  0.21 of it, and the ten lay within a tenth of each other. Code past its bound is past it in every run, so a busy
  machine is no reason to raise a bound. What a figure waits for and does not compute is not in it: a pause is held
  by a test.
- `scripts/proven-baseline.json` lists the modules older than this rule. It only shrinks. A change of
  one of them is still held by `project.new-code-tested`: every changed line runs under the tests.

# What it does not do yet

The gate itself measures the coverage and runs the benchmarks of JavaScript modules. A Rust module is held to its
three entries here; its benchmark is a step of its own in CI (`cargo bench -- --check`), and its coverage is judged
by `project.new-code-tested`, which asks for every changed line and not for 100 % of the file. Not every proof has
cases in `proofs/Cases.lean`: the device decoder has none yet.

The owner's measure is wider: a capability also needs an example and its documentation. The gate asks for neither
yet, so a registered module is tested, measured and proven, and not by that alone complete.

# Failure behaviour

The gate names the module and what it lacks. CI's deploy needs the job that runs it, and the hooks
run it before a commit and a push.

Before a commit it asks for what the commit can break (`scripts/touched.mjs`): the modules whose source, test or
benchmark changed and those whose test reads what changed, a benchmark when a module of its figures changed, and Lean
when a proof did. What all share (the gate, a helper of several tests, what pins the tools) and what cannot be told
select everything. It says how many it left, and names them with `PROVEN_NAMES=1`. Before a push and in CI everything
runs: no argument and no setting of a workflow gives the short form, which `test/proven.test.mjs` holds.

What a test reads is taken from its text, so a test names the file or its folder in words: a path put together from
parts alone is seen by nobody, and the modules it covers would wait for the push. On 2026-12-29 each of the 83 tests
was watched as it ran, and every one of the 704 reads was one the text had told.

# Verification

```sh
node test/proven.test.mjs
node scripts/proven.mjs
```
