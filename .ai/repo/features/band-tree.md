---
schema: feature/v1
id: band-tree
kind: feature
title: Every band of the plan stands in one tree at the left, on every view
short_title: The tree of bands
headline: Find a band by its kind, its name or a frequency, and see where something is heard before you go there.
summary: The bands of the frequency plan stand in one tree by kind, use and place; a field finds one by name or frequency, a branch says how many signals are heard in it, and the tree stays in view beside every receiver view until you fold it.
status: stable
weight: 23
rules: [project.new-code-tested, project.proven-and-measured, fleet.capability-exists-on-every-surface]
docs: [README.md, docs/tree.md]
tags: [ui, receiver]
---

## What it does

It keeps every band of the plan one click away. The branch of the tuned band is open, a band says where it lies and what one does there, and one the chosen radio does not receive is marked before you click it. From 1024 px wide the tree stands beside the FM view too; `B` or the rail's button folds it, and it stays as you left it. On a phone it is a drawer.

## What it does not do

It counts only the signals inside the span the radio looks at now, so a branch without a number is not a silent band.

## Evidence

- test: FM listening view keeps the tree of bands, the dial, the waterfall and the station list together
- test: the list of bands says where each lies, what one does there and how many signals are heard
- test: a band is found by its name or its frequency, and the tree remembers what a hand opened
- test: test/tree.test.mjs
- doc: The bands stand in one tree by the alphabet
- explained: Name, 446 or 148-150
- ui: bands-list
- api: /api/bands
- mcp: presets
- opens: ?f=98.000&sr=8&m=wfm&listen=99.1
- module: src/band-tree.js
- module: src/tree.js
