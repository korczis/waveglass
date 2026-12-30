---
schema: context/v1
id: ai.repo.ci
kind: context
title: CI model
description: The CI model Majordomus reads (gates.yaml) — which job of ci.yml runs which gate, and the at-finish gate done that makes finish ask production.
status: active
scope: subtree
providers: ["*"]
audience: [human, agent]
composition: extend
order: 100
---

# CI model

`gates.yaml` tells Majordomus what this repository's CI runs. Every push and pull request runs
the whole `test` job, so one class matches every path.

The gate `done` is not run by CI: `majordomus finish` runs it (`at-finish: true`), because the
policy requires `publication_current`. `node scripts/done.mjs` answers 0 when the task's head is
on `main`, GitHub Pages serves a build that contains it, and that build's Verify production jobs all
passed; 10 while one of those does not hold; 12 when it cannot read one of them. Rule
`fleet.done-means-deployed-and-verified`; its tests are `test/done.test.mjs` (gate `done-lib`).
