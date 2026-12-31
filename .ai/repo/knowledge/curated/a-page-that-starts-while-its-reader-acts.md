---
schema: knowledge/v1
id: a-page-that-starts-while-its-reader-acts
kind: knowledge
class: lesson
title: "A page that starts while its reader acts: what it does by itself gives way, and what it redraws leaves the focus"
description: "Before changing start() or restore() in src/app.js, or anything that draws a list its reader may be working in."
status: verified
epistemics: observed
date: 2026-12-30
tags:
  - ui
  - start
  - focus
about: "src/app.js"
route: project
provenance:
  origin: authored
---

# A page that starts while its reader acts: what the code does not say

- **Everything the page does by itself asks the signal of its start.** `start()` takes `linkOnly = selectRadio()`, and
  any radio its reader chooses aborts it. The link's tuning asked it, the radio of last time did not, so
  one chosen during a slow start gave its place to the last one (read in the code, tested in `test/radios.cjs`). A new step of the start
  that tunes or opens something asks it too, and once more after each `await`.
- **`innerHTML` ends the focus and the caret.** So does taking a form out of the page and putting it back in the same
  place. A list that is drawn again when a server answers late keeps the rows that read the same (`draw` in
  `src/gear/add.js`).
- **A device chosen in the browser's window is allowed, whatever the browser's list says.** `getDevices` and `getPorts`
  can be refused on their own, so the handle that came from the window is used as it is (`refresh` in `src/gear/local.js`).
