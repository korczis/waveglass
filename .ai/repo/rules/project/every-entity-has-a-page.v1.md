---
id: project.every-entity-has-a-page
version: 1
kind: rule
title: Every entity the radio's data holds has one derived page, linked, indexed and served for programs
description: scripts/routes.mjs derives one route per entity of the data and is the only list of pages; scripts/build.mjs renders each from data-driven component specs with canonical, OpenGraph and JSON-LD, and derives the sitemap, robots.txt, llms.txt, the search index and the static JSON API from the same routes; the MCP tool entity and GET /api/entities answer from server/entities.json; a unit gate and a browser gate hold it.
statement: Yield every entity of the data (every kind of its KINDS: the guides, the papers of families, stations, bands, device protocols, the knowledge base's modulations, signals, laws and sources, modes, DSP stages, drivers, features, examples, MCP tools, API operations, the program's modules and its recorded decisions) from scripts/routes.mjs and nowhere else; link every mention of an entity through its link function; render each page from component specs whose static markup carries every fact; derive sitemap.xml, robots.txt, llms.txt, search.json and the static API with its OpenAPI document from the same routes; keep server/entities.json current (node scripts/routes.mjs --check) so the MCP tool entity, WebMCP and GET /api/entities answer what the pages show; and keep the CI steps "Every entity has its own page" and "The entity pages in a real browser" green, with Verify production opening a sample of the pages on production.
status: active
class: blocking
depends_on: [fleet.every-entity-has-a-page@1, project.new-code-tested@1, project.landing-is-derived@1]
tags: [information-architecture, derived, seo, api, mcp, ui, evidence]
---

# Rationale

The fleet rule `fleet.every-entity-has-a-page` (owner order of 2026-12-14) asks that every thing a
product's data holds has its own derived, linked, indexed, explained and interactive page. Before
this rule waveglass named its stations, bands, modes, DSP stages, tools and API routes only inside
the radio's sidebar, the landing's lists and the README's tables: nothing could be linked to,
searched for or found by a search engine. This rule says how waveglass meets the fleet rule.

# Required behaviour

- **One routes module.** `scripts/routes.mjs` reads the data and yields each entity's kind, id,
  path (`<kind>/<id>/`), title, summary, breadcrumbs, previous and next, catalogue row, search
  entry, relations and the radio state (`app/?…`, the app's own query) that opens it. A new kind
  is one entry of its `KINDS`; nothing else lists pages. A path two entities share, or a relation
  to an entity that does not exist, fails the build.
- **The kinds, and what is left out.** Guides (`docs/guides/*.md`: their relations are the entities
  their text links, and every entity a guide explains lists it under "Explained in"), the papers of families (`docs/papers/*.md`, by `scripts/families.mjs`: each member names its
  paper), stations
  (`sim/stations.json`), bands (`bands/*.rhai`,
  evaluated into `server/bands.json`), device protocols (`protocols/*.rhai`), the knowledge base's modulations,
  signals, laws and sources (`knowledge/`), modes (the shipped receive profiles, `profiles/receive/`), DSP stages (`server/dsp-chain.json` with
  `server/algoglyph-plates.json`), drivers (`drivers/*.json`), features (`.ai/repo/features/*.md`, stable),
  examples (`examples/`, `docs/examples/`, by `scripts/examples.mjs`: every entity an example touches lists it under
  "Examples"), MCP tools
  (`server/mcp.json`), HTTP API operations (`server/openapi.json`), the program's modules (each file of
  `native/`, `src/` and `scripts/` that git has, `scripts/modules.mjs`) and its recorded decisions (`.ai/repo/adrs/*.md`,
  each with a plain sentence in `docs/guides/decisions.json`). Declared out: algoglyph's
  plates (algoglyph's own entities with their own pages; a stage links to its plate), the API's
  schemas (shown on the operations that use them), the tests, benchmarks,
  proofs, rules and figures (evidence about the product: a feature's page links them, a module's page names them with
  their cases, bounds and theorems), the labs of the articles (`src/labs/`, which stand in their articles) and vendored code. The radio's page is also served by `waveglass serve`,
  where the entity pages do not exist, so it links to them by their address on the site and in a new tab; the
  entity pages link into the radio. Charts are drawn where the data has a
  shape across entities (the stations' levels, the bands' centres, the features' existence per
  surface); the other kinds are facts, tables and relations.
- **Data-driven components.** A page is a list of specs rendered by `site/templates/components.html`
  (facts, stats, tables, charts, related, prose, and a guide's figure: a model the reader drives,
  its controls in the address, its library loaded on use: ECharts, or for a node graph Cytoscape.js laid out by ELK, `src/graph.js`), in the Flowbite Pro shell the landing uses, with
  dark mode, from 375 px up. `src/entity.js` mounts the charts through one door to ECharts (each
  bar a link to its page), the tables' filter and sort, maximize and Escape, the search over
  `search.json`, the theme, and a notice when `revision.txt` names a newer build; the view's
  state lives in the address.
- **One link function.** `link()` of `scripts/routes.mjs` writes every link to an entity or a
  catalogue: on the landing, the catalogues, the entity pages and in README.md (generated by
  `node scripts/figures.mjs` between `entities` markers; `--check` refuses a stale one).
- **Indexed and served.** Each page has its canonical address on
  `https://korczis.github.io/waveglass/`, OpenGraph and schema.org JSON-LD (the entity and its
  breadcrumb list). `sitemap.xml`, `robots.txt`, `llms.txt`, `search.json`, `api/index.json`,
  `api/<kind>.json`, `api/<kind>/<id>.json` and `api/openapi.json` are written from the routes.
  `dist/openapi.json` and `dist/app/openapi.json` stay the radio's own API.
- **On a phone no table is cut at its side.** A table of more than two columns and up to 24 rows stands there row below
  row, each value under the name of its column (`.stacks`, `data-label`); a longer list scrolls. Until 2027-01-01 the
  last column of most such tables was out of sight at 390 px, and no gate looked: the page itself did not scroll.
  `test/entities.cjs` measures it.
- **For agents.** `server/entities.json` is the index (written by `node scripts/routes.mjs`); the
  MCP tool `entity` (stdio, `native/server/mcp.rs`, and WebMCP in the page, `src/app.js`) and
  `GET /api/entities` answer from it.
  It is committed, so it holds no number that moves with every edit, such as a file's count of
  lines: two pull requests green alone would leave the trunk red together. Such a number stands on
  the entity's page, which each build writes anew.

# Failure behaviour

`node test/entities.test.mjs` exits 1 when the routes yield more or fewer pages than the sources
hold, a built page is missing or extra, an internal link or anchor of any page of `dist/` leads
nowhere, or the link function, the clash check, the OpenAPI document or the README region
misbehave. `node scripts/routes.mjs --check` exits 1 on a stale `server/entities.json`.
`node test/entities.cjs` exits 1 when a route fails to load or to mount a component, a page
lacks its canonical address, OpenGraph or JSON-LD, an interaction or a link into the radio
fails, axe finds a WCAG 2.2 AA violation or the page scrolls sideways, or the console reports an
error. The browser test runs in parts side by side (`--part <k>/<n>`), divided by a rule over the
site's own routes and labs (`test/entity-parts.cjs`); `node test/entity-parts.test.mjs` exits 1 when
a route, lab or step is in no part or in two, or a part is run by no CI job. The deploy needs every
part; Verify production runs the parts on a sample of every kind against production.

# Verification

```sh
node scripts/build.mjs
node scripts/routes.mjs --check
node test/entities.test.mjs
node test/entity-parts.test.mjs
node scripts/serve.mjs dist 8076 &
WG_COVERAGE=test/.out/cov-entities.json node test/entities.cjs
```
