---
id: project.the-layer-learns
version: 1
kind: rule
title: What a change teaches goes into .ai in the same change
description: The owner's order of 2026-12-29. A trap met, a decision taken or a check found missing is written where the next worker reads it, in the commit that met it; nothing is written when nothing was learned.
statement: Before each commit ask what the work taught that the code, the tests and the documents do not say, and put it into .ai/repo in the same change - a decision into adrs/, a constraint into rules/, a trap or a measured fact into knowledge/curated/, a check into ci/gates.yaml; mend or delete what the change made untrue there; add nothing when there is nothing.
status: active
class: advisory
depends_on: []
tags: [governance, knowledge, quality]
---

# Rationale

On 2026-12-29 the owner required that `.ai/` of this project is improved continuously, with every commit. What one session finds out is lost
with it unless it stands in the repository; a note written weeks later is written from memory.

# Required behaviour

- The lesson lands with the change that taught it, not in a round of documentation afterwards.
- It goes to one place. A fact another file already says is linked, not said again (`knowledge/curated/README.md`).
- A measured fact carries its date, what measured it and what it does not prove.
- What a machine can decide becomes a gate or a test; a rule for a reader is the second choice.
- A rule, note or gate the change makes untrue is mended or removed in the same change.
- This repository is public: no name, address, host, serial number or place of anybody's radio.

# What it does not ask

Not every commit changes `.ai/`. A note written to have one is noise that the next worker pays for.

# Verification

A reviewer reads the change for it. No gate decides whether something was learned, so none claims to; the notes and
rules themselves are checked by `majordomus doctor`, at each commit once `core.hooksPath` is `.githooks`.
