---
id: project.new-code-tested
version: 1
kind: rule
title: Every line a change adds runs under the tests, the page's code in a real browser
description: A change to src/**/*.js, native/**/*.rs or scripts/*.mjs|cjs ships with tests that run every line it adds or modifies; the page's code, its Workers included, is exercised end to end by the Playwright browser test. scripts/coverage.mjs refuses a changed line no test ran, unless the line carries a written reason why it cannot run under the tests.
statement: Cover every line a change adds or modifies with tests that run it - the page's code (src/**/*.js) through the browser suites (test/*.cjs) in a real browser, the page and every Worker it starts (WG_COVERAGE), the server and everything else in Rust (native/**/*.rs) through its crates' tests (scripts/rust-coverage.sh, cargo llvm-cov), the Node scripts through their CI runs (NODE_V8_COVERAGE) - and keep the CI step "Every changed line ran under the tests" green; a line that cannot run under the tests carries `// untested: <reason>` (or a block between `// untested-begin: <reason>` and `// untested-end`), and every exemption is listed in every run.
status: active
class: blocking
depends_on: []
tags: [testing, coverage, e2e, playwright, quality]
---

# Rationale

The owner's order of 2026-11-22, for every project: every change ships tests that run every line
it adds or modifies, browser code through real end-to-end Playwright tests, enforced by a gate
that refuses any changed line no test ran, by file and line. waveglass's own history shows why:
the first browser run of the live page's receiver in a Worker found a wasm memory view detached
by the call that grew it, which no unit test of the helpers could have met, and the gate's first
run found the browser test lost the coverage of every document it navigated away from.

# Required behaviour

- The change is the diff from a base: `COVERAGE_BASE` (CI: the pull request's base, or the
  commit before the push), else the merge base with origin/main; where that is HEAD itself,
  HEAD when the working tree holds the change, else HEAD's first parent. Untracked files count
  whole. A repository with no base is refused, never judged against nothing.
- Judged: `src/**/*.js` by the browser suites' coverage (`test/browser-coverage.cjs`): V8 block
  coverage of the page, read before every navigation, and of every Worker the page starts,
  attached over CDP and mapped back to `src/dsp.js` by the functions' source text; one reading
  per suite and mode, as CI's step lists them; a line any of them ran is covered. `native/**/*.rs` by cargo llvm-cov over the
  tests of every crate git knows, the programs they start included (`scripts/rust-coverage.sh`). `scripts/*.mjs|cjs` by Node's coverage of their CI runs.
- A changed line is covered when any of its characters ran. Blank lines, comments and
  punctuation-only lines are never judged.
- The page's code is judged whole besides: with `--whole`, every line of every `src/**/*.js` ran in a
  browser in one of the suites, or says why it cannot. There is no baseline: a file no page of the
  tests loads is refused. The Rust is judged whole in the same run: every line of `native/` outside tests,
  examples and benchmarks, and a file with code that no crate's tests read is refused.
- An exemption is a trailing `// untested: <reason>` on the line, or alone on the line above it,
  or a block between `// untested-begin: <reason>` and `// untested-end`. A
  marker without a reason is refused, and every exemption is printed in every run.
- `test/coverage-gate.test.mjs` proves the gate against what it must refuse: an absent reading,
  a changed line of the page and of the server no test ran, a repository with no base, a marker
  without a reason, a block left open.

# Failure behaviour

`scripts/coverage.mjs` exits 1 and names every changed line no test ran
(`<file>:<line>: never ran under the tests: <code>`), every marker without a reason, and every
missing reading. CI's deploy needs the job that runs it, so a refused change does not deploy.

# Verification

```sh
scripts/rust-coverage.sh test/.out/rust
WG_COVERAGE=test/.out/cov-sim.json node test/e2e.cjs --mode sim
WG_COVERAGE=test/.out/cov-demo.json node test/e2e.cjs --mode demo
node test/coverage-gate.test.mjs
# --browser once for each browser suite's reading, --rust once for each .lcov (<crate>.lcov, <crate>-lib.lcov)
readings="--browser test/.out/cov-sim.json --browser test/.out/cov-demo.json --rust test/.out/rust/<crate>.lcov --node <NODE_V8_COVERAGE dir>"
node scripts/coverage.mjs $readings
node scripts/coverage.mjs --whole $readings
```
