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
  limits the silence instead, and what does not need the file does not wait for it (`soon` and `left` in `pickSource()`).
- **Whoever goes on without something owes it an end.** The first cure let the start go on and handled the late failure
  only: a radio that came late was dropped, and the page went on saying that it loads. What is known of it stands in one
  place (`sim` in `src/app.js`), and the orders in which it, another radio and the reader can come are a table in
  `test/listening-again.test.mjs`. A new state or event there is a new row.
- **Limits one after another add up.** Ten seconds for the server, three for the radio and three for the modules were
  sixteen for a link that needed none of them. A start has one clock.
- **An error the browser makes is English, and the catalogue can spoil it.** `heard()` tries every message with a place
  in it, and "Out of memory" fits "{1} of {2}": the Czech page would have said "Out z memory". Words of an engine that
  a reader can meet are named in `src/i18n.js` before the catalogue is asked.
- **A Worker's rejected promise reaches nobody.** `worker.onerror` hears a thrown error, not a rejection of an async
  `onmessage`: the Worker catches it and posts what went wrong.
- **A test that swaps the maker of a Worker cannot see what the maker leaks.** The blob URL of each start stood inside
  `WaveglassDsp.air`, which the test of fifty starts had replaced. Replace what the browser gives (`Worker`, `URL`,
  timers), not the page's own function.
