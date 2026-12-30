---
id: project.every-control-tested
version: 1
kind: rule
title: Every control, page, form and address parameter is used by a test in a real browser
description: Whatever a reader can click, type into, choose, send, open or write into the address is used by a Playwright test with real input. The controls are found in the running pages by a probe, never listed by hand; the policy is ui/tested.rhai, and scripts/ui-tested.mjs refuses what no test used.
statement: Use every interactive element, page, link, form and address parameter of the site and the app in a Playwright test, with the mouse, the keyboard or the browser's own picker and never by a script's click - and keep the CI step "Every control was used by a test in a real browser" green; what cannot be tried stands in ui/tested.rhai under `untried` with its reason, and leaves it once a test tries it.
status: active
class: blocking
depends_on: [project.new-code-tested@1]
tags: [testing, e2e, playwright, ui, quality]
---

# Rationale

The owner's order of 2026-12-26: every interactive element, page, route, form and URL is covered
by Playwright tests, 100 %, derived and data driven. Line coverage does not show it: a handler
can run because a test called it, while the button that should call it is covered by another element.

# Required behaviour

- `test/ui-probe.js` runs in every page of every browser suite (`test/ui-record.cjs`, wired into
  `test/browser-coverage.cjs`). It names each control as the page builds it, also those a script
  adds later, and notes the browser's own events on it. An event a script made does not count,
  except for the kinds the policy marks `set`, which a test changes through the browser's picker.
- A page is named by its canonical address: the pages of one kind are one, and so are the two languages.
- A parameter is found when the page asks its own address for it, and used when the address had it.
- `test/ui.cjs` opens every page of the build and follows one link of each kind on each kind of page.
- `ui/tested.rhai` says what a control is, which event proves it, and what is untried and why.
- What a library draws (`drawn` in the policy: Swagger UI in the page of the API) is named by its tag and first
  class, and only inside that library's box: its ids are new at each load. `test/site.cjs` opens every operation
  of both documents there and uses each kind of control.
- A new control needs a stable id, a name or a `data-*` attribute, so that it can be told from others.

# Failure behaviour

`scripts/ui-tested.mjs` exits 1 and names every control, page and parameter no test used, every
reason that is empty, and every entry of `untried` that a test now tries or no page has. CI's
deploy needs the job that runs it.

# Verification

```sh
WG_COVERAGE=test/.out/cov-ui.json node test/ui.cjs
node --test test/ui-tested.test.mjs
node scripts/ui-tested.mjs test/.out/cov-*.ui.json   # after every browser suite; in CI scripts/readings.mjs first asks every job for its own
```
