---
schema: feature/v1
id: done-gate
kind: feature
title: Work is done only when it is on main, served by Pages and verified there
short_title: Done means deployed and verified
headline: A change counts as done only when this site serves it and its production check passed.
summary: scripts/done.mjs answers 0 only when the head is on main, the build GitHub Pages serves (revision.txt) contains it and that build's Verify production job passed; it is the at-finish gate of .ai/repo/ci/gates.yaml, so majordomus finish refuses anything less.
status: stable
weight: 150
rules: [fleet.done-means-deployed-and-verified, project.new-code-tested]
docs: [README.md, .ai/repo/ci/gates.yaml]
tags: [quality]
---

## What it does

It reads git, the commit production serves and the Verify production job of that build, and answers done (0), not yet (10) or could not tell (12), saying why.

## What it does not do

It deploys nothing and changes nothing; an unreachable site or API is "could not tell", never done.

## Evidence

- test: test/done.test.mjs
- doc: Done means merged, deployed and verified
- explained: A change is done only when it is on main
- opens: #matrix

## Existence

- deployed: not applicable, the gate is a command run at finish on the worker's machine and reads production rather than being served by it; Verify production is one of its inputs
- ui: not applicable, the gate is a command whose answer is an exit code and a line; the page shows the commit it judges in revision.txt and the matrix it guards
- api_mcp: not applicable, the gate judges this repository's delivery, not the radio; it runs as a Majordomus gate, which serves its verdict through Majordomus's own API and MCP
