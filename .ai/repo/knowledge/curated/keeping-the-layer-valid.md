---
schema: knowledge/v1
id: keeping-the-layer-valid
kind: knowledge
class: lesson
title: "Keeping this .ai/ layer valid: a green doctor can sit on a degraded index"
description: "Before adding a kind of document to .ai/ or docs/, or front matter to one, and after a Majordomus upgrade."
status: verified
epistemics: observed
date: 2026-12-24
tags:
  - majordomus
about: ".ai/manifest.yaml"
route: project
provenance:
  origin: authored
---

# Keeping this layer valid

Observed with Majordomus 1.5.1 on 2026-12-24.

**A green doctor can sit on a degraded index.** `majordomus doctor` reported 0 failures while the
index carried 8 diagnostics: guides with front matter keys the kind `document` does not have, a
feature naming a YAML file under `docs`, a review holding a run of NUL bytes, and provider files
outside the scope. The index names them on standard error: `majordomus release next 2>&1 | grep -E
'ERROR|WARN|index built'` must say `diagnostics=0 state=Ok`.

**CI has no Majordomus, so the build holds the shape.** `scripts/guides.mjs` refuses a guide's
unknown front matter key (its place on the site is `docs/guides/guides.json`), `scripts/existence.mjs`
a feature doc that is not Markdown, `decisions()` of `scripts/guide-render.mjs` a decision without its
title, status or date, and `scripts/release.mjs --check` a malformed release record.

**The deployments section stays empty.** `deployment/v1` describes a container that listens on a
port; GitHub Pages is neither. What production serves is judged by `scripts/done.mjs`.

**An upgrade of the tool is followed by** `majordomus rules vendor update`, `majordomus init
--extend` and `majordomus update`: the first moved only the package's source revision from 1.5.0 to
1.5.1, the other two changed nothing.
