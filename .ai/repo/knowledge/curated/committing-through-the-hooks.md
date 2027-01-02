---
schema: knowledge/v1
id: committing-through-the-hooks
kind: knowledge
class: lesson
title: "Committing through the hooks: a fresh worktree has no wasm, and a wrapped hook is not seen by the doctor"
description: "When a commit or a push is refused in a new worktree, or before changing what core.hooksPath names."
status: verified
epistemics: observed
date: 2026-12-29
tags:
  - hooks
  - worktrees
  - gates
about: ".githooks/pre-commit"
route: project
provenance:
  origin: authored
---

# Committing through the hooks: what the code does not say

- **A fresh worktree has no `src/wasm/*.wasm` and no `node_modules`.** Git ignores both. A commit that touches `src/`,
  `native/`, `proofs/`, `bench/` or `test/` runs the gate `proven`, which says what is not built and that
  `scripts/native.sh --no-tests` builds it. Copying the modules from a worktree whose `native/` is the same is quicker.
- **A shim may run another Rust than `.rust-version` names.** An older one fails in a dependency, not in this code:
  `use of unstable library feature` in `rtc-mdns` with 1.90 (2026-12-30). Put the pinned toolchain's own `bin` first on
  `PATH`; `rustc --version` in `native/` says which one runs.
- **`server/entities.json` is compiled into the server.** Written anew while the Rust tests run, it fails
  `what_the_page_is_built_from_is_answered_without_a_radio` for no fault of the code: run that test again.
- **A commit is asked less than a push.** `proven` tests the modules the commit can break and counts what it left; the
  rest, Lean for a changed module of `src/` too, is first asked by the push. `node scripts/proven.mjs` asks all of it now.
- **`majordomus doctor` reads the hook file for its own call.** A hook that only calls another script fails it with
  "FAIL wiring doctor-on-commit", and `core.hooksPath` is one setting for every linked worktree, so all of them are
  refused at once.
- **Ask git whether there is a commit.** A hook's refusal behind a pipe leaves the pipe's exit code: read
  `git log -1`, not the end of the output.
- **A busy machine fails a test that waits on the machine's own clock.** `test/keep-up.test.mjs` did, 4 runs of 12: it
  is given a clock it turns itself, never a longer wait. A figure "past its bound" is not the load: `bench/measure.mjs`
  counts the processor's time, so look at the code.
- **Green tests and less than 100 % of functions is a test that rests on luck.** A callback given to a filter runs only
  when the list holds something: two of `src/gear/room.js` ran only when a second press came within 20 ms, and the push
  failed under load. Delay what the test takes for granted, and the lcov report names the line (`FNDA:0`); then wait
  until the other side has it.
- **The site audit starts Chrome**, so no hook runs it; CI does, before each deploy.
- **A test that waits for ever is first a question to the code.** On 2026-12-30 a test stood still for ten minutes and
  held up every other build: a question to the radio that nobody answered was never given up, so in the page the
  recording would never have closed. `src/whole.js` bounds it, and `test/whole.test.mjs` asks a radio that is silent.
- **A build that others wait for ends by itself.** Give Node's tests `--test-timeout`, the whole call a time limit, and
  free a shared lock in a `trap` on `EXIT`, never in a line after the command.
- **`lake build` does not read `proofs/Cases.lean`.** Its errors came first out of the hook, minutes into a commit. Ask
  it alone in seconds: `cd proofs && lake env lean --run Cases.lean > /dev/null`.
- **A conflict may carry a third marker.** Where git shows the base too, a line `||||||| <commit>` stays behind when only
  the other three are taken out. `git diff --check HEAD` names it.
