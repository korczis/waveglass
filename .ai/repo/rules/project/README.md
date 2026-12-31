---
schema: context/v1
id: ai.repo.rules.project
kind: context
title: Project rules
description: The rules this repository writes for itself, resolved together with the vendored baseline.
status: active
scope: subtree
providers: ["*"]
audience: [human, agent]
composition: extend
order: 100
---

# Project rules

The rules this repository writes for itself. The format, the loading and the composition
are the section's, in `../README.md`, and are not repeated here.

A file here is `<slug>.v<version>.md`, and the file name is a convenience: identity is the
`id` and `version` in the front matter. A project rule may add a constraint the vendored
baseline does not carry. It may not reuse a vendored identity, weaken a vendored rule, or
exist only to restate one — the effective set is additive and has no override mechanism,
so a rule that contradicts its baseline is two rules in force at once.

A rule with an `x-majordomus` block claims the tool enforces it, and that claim is checked
in both directions. A rule without one is normative for whoever reads it and enforced by a
reviewer; `class` still says what a violation means. Write the second kind when the tool
cannot decide the question — a validator that always passes is worse than admitting a
reviewer owns it.

The rules, written by `node scripts/figures.mjs`:

<!-- rules:begin -->

| Rule | What it says |
| --- | --- |
| [`project.articles-are-papers`](articles-are-papers.v1.md) | An article of the site is a paper, with labs the reader drives |
| [`project.devices-are-data`](devices-are-data.v1.md) | A device is data; the page has one list, one way to connect and one renderer of settings |
| [`project.every-control-tested`](every-control-tested.v1.md) | Every control, page, form and address parameter is used by a test in a real browser |
| [`project.every-entity-has-a-page`](every-entity-has-a-page.v1.md) | Every entity the radio's data holds has one derived page, linked, indexed and served for programs |
| [`project.every-voice-band-is-heard`](every-voice-band-is-heard.v1.md) | Every band where a voice can be tuned in is heard by a test |
| [`project.landing-is-derived`](landing-is-derived.v1.md) | The landing and the existence matrix are derived from the repository and current with it |
| [`project.layers-stay-apart`](layers-stay-apart.v1.md) | The radio, the web and the bridges between them import only what their layer may |
| [`project.markdown-in-sync`](markdown-in-sync.v1.md) | The documents say what there is: derived where data can say it, and read again when their source changes |
| [`project.new-code-tested`](new-code-tested.v1.md) | Every line a change adds runs under the tests, the page's code in a real browser |
| [`project.no-new-python`](no-new-python.v1.md) | No Python: the last file was ported on 2026-12-26 and none comes back |
| [`project.no-thin-page`](no-thin-page.v1.md) | A page of the reference says everything its record holds, and says it right |
| [`project.proven-and-measured`](proven-and-measured.v1.md) | Every module is tested whole, measured by a benchmark and proven in Lean 4 |
| [`project.the-layer-learns`](the-layer-learns.v1.md) | What a change teaches goes into .ai in the same change |

<!-- rules:end -->
