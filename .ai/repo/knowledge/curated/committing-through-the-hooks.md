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
- **A commit is asked less than a push.** `proven` tests the modules the commit can break and counts what it left; the
  rest, Lean for a changed module of `src/` too, is first asked by the push. `node scripts/proven.mjs` asks all of it now.
- **`majordomus doctor` reads the hook file for its own call.** A hook that only calls another script fails it with
  "FAIL wiring doctor-on-commit", and `core.hooksPath` is one setting for every linked worktree, so all of them are
  refused at once.
- **Ask git whether there is a commit.** A hook's refusal behind a pipe leaves the pipe's exit code: read
  `git log -1`, not the end of the output.
- **A busy machine fails two kinds of checks.** A figure "past its bound" is the load: commit again when it is under 90.
  A test that fails only then waits on the machine's own clock (`test/keep-up.test.mjs` did, 4 runs of 12): it is
  given a clock it turns itself, never a longer wait.
- **The site audit starts Chrome**, so no hook runs it; CI does, before each deploy.
- **A test that waits for ever is first a question to the code.** On 2026-12-30 a test stood still for ten minutes and
  held up every other build: a question to the radio that nobody answered was never given up, so in the page the
  recording would never have closed. `src/whole.js` bounds it, and `test/whole.test.mjs` asks a radio that is silent.
- **A build that others wait for ends by itself.** Give Node's tests `--test-timeout`, the whole call a time limit, and
  free a shared lock in a `trap` on `EXIT`, never in a line after the command.
