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
  `native/`, `proofs/`, `bench/` or `test/` runs the gate `proven`, whose benchmarks then end in "a figure is past its
  bound" over an ENOENT: the module is missing, nothing is slow. Build the modules, or copy them from a worktree whose
  `native/` is the same.
- **`majordomus doctor` reads the hook file for its own call.** A hook that only calls another script fails it with
  "FAIL wiring doctor-on-commit", and `core.hooksPath` is one setting for every linked worktree, so all of them are
  refused at once.
- **Ask git whether there is a commit.** A hook's refusal behind a pipe leaves the pipe's exit code: read
  `git log -1`, not the end of the output.
- **The site audit starts Chrome**, so no hook runs it; CI does, before each deploy.
