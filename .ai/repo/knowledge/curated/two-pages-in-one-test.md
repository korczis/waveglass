---
schema: knowledge/v1
id: two-pages-in-one-test
kind: knowledge
class: lesson
title: "Two pages in one test: a clock that jumps waits until the other side was heard, and a state that was there before is no sign of the new one"
description: "Before writing or changing a test of two sides that talk through a gate or a room (test/room.test.mjs, test/share.test.mjs)."
status: verified
epistemics: observed
date: 2026-12-29
tags:
  - testing
  - sharing
about: "test/share.test.mjs"
route: project
provenance:
  origin: authored
---

# Two pages in one test

One test of `test/share.test.mjs` failed in about one run of five on a loaded machine and passed alone. More patience did not
help: with a wait of 20 s it still failed. Both causes were in the test.

**A clock that jumps waits until the other side was heard.** The host takes a guest that was silent for 40 s as gone. Four
jumps of 15 s in a row are more than that, when the guest had no turn between them. After each jump the test waits
until the host has answered (`passes` in the test), then moves the clock again.

**A state that was there before is no sign of the new one.** The device went and came back in one step, and the test waited for
"the friend sees it". The friend saw it all along, still in the run of the host that was over, and a press made for that run
is ignored, as it should be. Wait for the loss first, then for the return.
