---
id: project.articles-are-papers
version: 1
kind: rule
title: An article of the site is a paper, with labs the reader drives
description: The owner's order of 2026-12-26. test/papers.test.mjs refuses an article of docs/guides/, docs/stages/, docs/modes/ or docs/protocols/ without an abstract, equations, cited works, labs with tasks, its limits and a conclusion; the list of those still to be written only shrinks.
statement: Write each article of docs/guides/, docs/stages/, docs/modes/ and docs/protocols/ as a paper - an Abstract first, numbered equations, works cited from docs/guides/references.json, at least two labs of src/labs/ beside what they explain, Limits, a Conclusion and the References - in both languages; give each lab tasks it judges itself, each with an answer that solves it; hold every number of waveglass to the code and every claim of a lab to its equation by a test; remove an article from scripts/papers-baseline.json in the change that makes it a paper, and never add one.
status: active
class: blocking
depends_on: [project.every-entity-has-a-page@1, project.new-code-tested@1, project.proven-and-measured@1]
tags: [guide, documentation, labs, quality]
---

# Rationale

The owner, 2026-12-26, verbatim: "vsechny articly rozvin na rozsah akademickeho paperu, idealne pridej labs a
interkativne dema". Asked through the dialog the same day (session afdcbfa9-116a-42b5-84d5-2ccdc1abcbe4) which
articles are meant, the owner chose, verbatim: **"Průvodci + DSP waveglass (Recommended)"**: the guides, and the pages of
the DSP stages, the modes and the protocols, in Czech and English, one part after another, the guide to the principle first
as the model for the rest.

# Required behaviour

- `scripts/papers.mjs` says what a paper has (`PAPER`) and what an article lacks (`lacks`).
- An equation is `$$ … $$` with `<a id="eq-<id>"></a>` under it. Its number is counted, and a link to it must carry that number.
- A work is cited by the label its entry gives; `node scripts/figures.mjs` writes the list under `## References`. Each entry was found by its DOI; none is written from memory.
- A lab is one file, `src/labs/<id>.js`: its controls, what it measures, its model, its drawing and its tasks. An
  article places it with `<!-- lab:<id> -->`; its settings stand in the address under its own name.
- A figure somebody measured (how many presses of a hundred are read) says how it was measured, and the code it was
  measured on stands in `scripts/markdown-map.json` over the article. The decoder learnt to join splinters of noise on
  2026-12-28, and until the next day the papers of three remotes still gave the figures of the one before, up to two decibels off.
- A lab that follows the receiver's steps follows them as they are now: it changes with them, its tasks too.
- A lab is the page's own computation. Where it stands for the receiver, the article says so in its Limits.

# What it judges

The guides, and an article for each DSP stage (`docs/stages/<id>.md`), mode (`docs/modes/<id>.md`) and device protocol
(`docs/protocols/<id>.md`), each under the entity's own name (`CARRIERS` of `scripts/guides.mjs`). A new entity of these
kinds comes with its article.

Those still without one stand in `scripts/papers-baseline.json`, listed by folder. The trunk's list is what it is held to:

- A folder the trunk already judges only gets shorter. A path added to it is refused.
- A folder the trunk does not judge yet comes with everything it lacks, once.
- A folder never leaves the list, also when it is empty. Otherwise it could come back in the next change with a longer one.
- Without a trunk to compare with, the test fails.

# Failure behaviour

`node --test test/papers.test.mjs` names the article and what it lacks; the build refuses a wrong number, an unknown work
or lab, and mathematics that cannot be read. Both run in the CI job the deploy needs.
