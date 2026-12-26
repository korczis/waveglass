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

The owner, 2026-12-25: "from now on, musi mit test 100 % test coverage, benchee benchamrsks + lean 4,
this must be enforced, this is mission critical software". The same evening showed why: the player
started again with 150 ms in hand on a network that pauses for 500, so one pause was three gaps, and
no test, figure or proof said how deep the audio must stand.

# Required behaviour

- `proofs/registry.json` names for each module its `test`, `bench` and `proof`, or
  `"proof": { "none": "<why>" }` where it computes and decides nothing.
- A proof is about the module's own definitions, with no `sorry` and no axiom of its own.
  `proofs/Cases.lean` prints what the proven definitions answer, and the gate holds the page's code
  to it, so a proof cannot be of something else than what runs.
- A benchmark prints a line a figure and refuses one past its bound with `--check`.
- `scripts/proven-baseline.json` lists the modules older than this rule. It only shrinks. A change of
  one of them is still held by `project.new-code-tested`: every changed line runs under the tests.

# What it does not do yet

The gate measures the coverage and runs the benchmarks of JavaScript modules. A Rust module is held to its
three entries; its coverage gate comes with the server in Rust.

# Failure behaviour

The gate names the module and what it lacks. CI's deploy needs the job that runs it, and the hooks
run it before a commit and a push.

# Verification

```sh
node test/proven.test.mjs
node scripts/proven.mjs
```
