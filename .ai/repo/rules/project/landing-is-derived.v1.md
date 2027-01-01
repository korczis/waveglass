---
id: project.landing-is-derived
version: 1
kind: rule
title: The landing and the existence matrix are derived from the repository and current with it
description: The landing at the site root, the README's existence table and the matrix itself are rendered from the feature registry and the tree at build time; scripts/existence.mjs refuses a new gap against a baseline that only shrinks, and the browser test holds the landing to what the build derived.
statement: Keep every fact the landing (site/templates/index.html, rendered by Zola from the model of scripts/landing.mjs) and the README's existence table state derived from the repository - the feature cards from .ai/repo/features/*.md, the numbers from sim/stations.json, server/openapi.json, server/mcp.json and the tests, the figures and their captions from README.md, the matrix from scripts/existence.mjs - and never typed; give every feature of the registry its evidence anchors and keep each anchor resolving; pay or declare (with a reason) every gap, and keep the CI steps "Existence matrix" and "The landing in a real browser" green, so that the root serves a landing that matches the tree it was built from.
status: active
class: blocking
depends_on: [fleet.capability-exists-on-every-surface@1, project.new-code-tested@1]
tags: [landing, existence, derived, pages, documentation]
---

# Rationale

The owner's order of 2026-12-14: a luxurious README and a project page on GitHub Pages as the
landing, both derived, inferred, dynamic and generic, always up to date, and enforced from then on in `.ai`. A landing typed by hand goes stale the first time a step is renamed or a tool added, and
nobody notices: every pull request stays green. The fleet rule
`fleet.capability-exists-on-every-surface` asks for a derived existence matrix with a ratchet;
this rule names how waveglass meets it.

# Required behaviour

- **One registry.** A capability is a file `.ai/repo/features/<id>.md` (`schema: feature/v1`).
  Its `## Evidence` names anchors: `test:` (a step of `test/*.cjs`, a `check` of
  `test/*.test.mjs` or such a file by its path, or a `#[test]` function of `native/`), `doc:`
  (a phrase of README.md), `explained:` (text of `src/*.html|js`, a panel, a card or
  `site/templates/*.html`), `ui:` (an element id a browser test drives, or `in-<parameter>` of a block in
  `native/profile/blocks.json`), `api:` (a path of `server/openapi.json`), `mcp:` (a
  tool of `server/mcp.json`), `opens:` (an app query or a landing anchor). Its `rules:` name the
  rules that govern it. A column that does not apply says why under `## Existence`.
- **Derived cells.** `scripts/existence.mjs` computes each cell from those anchors and the tree
  (CI jobs, production job, rule classes); an anchor that resolves nowhere is refused, never
  ignored. The landing column is judged from the very markup `scripts/landing.mjs` renders.
- **A ratchet.** `scripts/existence-baseline.json` lists the tolerated gaps. A gap it does not
  list fails the gate; an entry that is no longer a gap fails until `--shrink` writes the
  smaller list; an entry added against the base commit fails. `test/existence.test.mjs` proves
  the gate both ways on fixtures.
- **No empty card beside a long one.** A list on the landing shows its first members (`ON_PHONE`, `ON_WIDE` in
  `scripts/landing.mjs`) and leads to its catalogue; the markup keeps a link to each entity. Until 2027-01-01 a short
  card (six laws on production that day, 22 modes once one more kind stood before them) was drawn 6,460 px tall beside 125
  sources, and the page was 31,000 px long, with every gate green: only the phone's length was measured. `test/landing.cjs`
  measures the blank part of each card and the length of the page on a wide screen too. On a phone, where the cards of a
  row are moved by a finger, each ends where its words do.
- **Derived pages.** `scripts/build.mjs` writes the landing to `dist/index.html` (every
  `{{value}}` and block placeholder resolved, or the build fails), the app to
  `dist/app/index.html`, the matrix to `dist/existence.json`; `node scripts/figures.mjs` writes
  the README's existence table between its markers, and `--check` refuses a stale one.
- **Old links keep working.** A link to the root that carries the radio's state (a query, or a
  hash that names no section of the landing) is forwarded to `app/` with it.

# Failure behaviour

`node scripts/existence.mjs` exits 1 and names each finding; `node scripts/figures.mjs --check`
exits 1 on a stale README table; `node test/landing.cjs` exits 1 when the landing loses a link,
an axe AA check, the forwarding or the matrix. Each runs in the CI job the deploy needs, so a
change that breaks one does not deploy.

# Verification

```sh
node scripts/build.mjs
node test/existence.test.mjs
node scripts/existence.mjs
node scripts/figures.mjs --check
node scripts/serve.mjs dist 8076 &
node test/landing.cjs --url http://127.0.0.1:8076/
```
