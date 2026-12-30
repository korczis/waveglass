---
schema: knowledge/v1
id: what-a-page-loads-may-fail-or-hang
kind: knowledge
class: lesson
title: "What a page loads may fail, hang or find no memory: who waits for it, and what is said"
description: "Before awaiting a file, a wasm module or an interpreter in src/, or showing the message of an error the browser made."
status: verified
epistemics: observed
date: 2026-12-30
tags:
  - ui
  - start
  - wasm
about: "src/app.js"
route: project
provenance:
  origin: authored
---

# What a page loads may fail, hang or find no memory: what the code does not say

- **A `catch` does not see what hangs.** A `fetch` without a limit neither answers nor fails, so whatever is awaited
  behind it never comes. A limit of the whole time would end a slow phone's download of `rhai.wasm` (4 MB). `partOf`
  limits the silence instead, and what does not need the file does not wait for it (`linkWaits` and `left` in `start()`).
- **An error the browser makes is English, and the catalogue can spoil it.** `heard()` tries every message with a place
  in it, and "Out of memory" fits "{1} of {2}": the Czech page would have said "Out z memory". Words of an engine that
  a reader can meet are named in `src/i18n.js` before the catalogue is asked.
- **A Worker's rejected promise reaches nobody.** `worker.onerror` hears a thrown error, not a rejection of an async
  `onmessage`: the Worker catches it and posts what went wrong.
- **A test that swaps the maker of a Worker cannot see what the maker leaks.** The blob URL of each start stood inside
  `WaveglassDsp.air`, which the test of fifty starts had replaced. Replace what the browser gives (`Worker`, `URL`,
  timers), not the page's own function.
