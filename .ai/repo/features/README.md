---
schema: context/v1
id: ai.repo.features
kind: context
title: Product features
description: What this repository's product does for a person, one feature per file, each made of things the other registries already own; every surface that presents a feature is derived from these files.
status: active
scope: subtree
providers: ["*"]
audience: [human, agent]
composition: extend
order: 100
---

# Product features

A **feature** is one thing this repository's product does for a person, stated once, in one
Markdown file here (`schema: feature/v1`). The front matter names what the feature is made
of — capability modules, commands, object kinds, rules, documents, decisions, claims, use
cases — each a typed reference the tool validates, and the presentation decisions nothing
can infer: the headline, the order, whether it is featured. Everything else a page or an
API says about a feature is derived from those references and never written here.

The contract is `share/schemas/majordomus/feature/feature.v1.schema.json` of the tool
distribution; a key it does not declare is an error, and a `schema:` version the tool does
not know is refused rather than guessed. The file name is the `id` is the route.

## Discovery

Nothing registers a feature. Declare the source class in `../knowledge/sources.yaml` and
every file here is discovered through the version-control index:

```yaml
  - id: feature
    kind: feature
    discovery: vcs
    pathspec: ':(glob).ai/repo/features/*.md'
    required: false
```

From then on, adding a file is the whole act: `majordomus product list` shows it,
`/api/v1/product/features` returns it, `majordomus://feature/<id>` serves it.

## Checking it

```bash
majordomus product validate     # schema, references with the nearest candidate, floors
```

## waveglass: evidence, the existence matrix and the landing

Every stable feature here is a row of the existence matrix and a card on the landing (rule
`project.landing-is-derived`, fleet rule `fleet.capability-exists-on-every-surface`). Beyond the
schema's front matter, its body carries what no tool can infer:

- `## What it does` and `## What it does not do`: the narrative.
- `## Evidence`: one anchor per line, each of which must resolve or the gate refuses it:
  `- test:` a step name (or part of one) of `test/*.cjs`, a `check` name of `test/*.test.mjs` or
  such a file by its path (`test/done.test.mjs`), or a `#[test]` function of `native/`;
  `- doc:` a phrase of README.md; `- explained:` text of `src/*.html|js`, a panel, a card or
  `site/templates/*.html`; `- ui:` an element id of `src/*.html` or `site/templates/*.html` that a
  test in `test/` drives (`#id`), or `in-<parameter>` of a block in `native/profile/blocks.json`;
  `- api:` a path of `server/openapi.json`;
  `- mcp:` a tool of `server/mcp.json`; `- opens:` the app query (`?f=…`) or landing anchor
  (`#…`) the landing's card links to; `- example:` the path of an example under `examples/` or
  `docs/examples/` that shows the feature: the pages of both link each other; `- module:` a module of `proofs/registry.json`
  that is the feature's own, so that its test and its proof stand on the feature's page. Name one only
  where what its test or its proof is about is what this feature does.
- `## Existence`: a column that does not apply, `- <column>: not applicable, <reason>`.

The columns (`tested`, `documented`, `enforced`, `landing`, `deployed`, `explained`, `ui`,
`api_mcp`) are derived by `scripts/existence.mjs` from those anchors, the front matter's
`rules:` and the CI workflow; see its header for each column's evidence. After a change here:

```bash
node scripts/existence.mjs           # the gate: exit 0 holds, 1 refused, each finding named
node scripts/existence.mjs --shrink  # after paying a gap: the baseline only shrinks
node scripts/figures.mjs             # the README's existence table
node scripts/build.mjs               # the landing, dist/existence.json
```
