---
schema: feature/v1
id: frequency-plan
kind: feature
title: The national frequency plan beside the dial, with a view for every band it names
short_title: Frequency plan
headline: Whatever you tune to, the page says who the frequency is given to and who uses it.
summary: The Czech regulator's open data, checked and joined into one file, says what each frequency is for. Every band of the plan a receiver has a use for opens with a view made from the plan.
status: stable
weight: 26
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, allocations/README.md, docs/guides/bands.md, docs/tree.md]
tags: [ui, data, rhai]
---

## What it does

It answers for the frequency on the dial: the services it is given to, those with priority in bold, the uses from the narrowest to the widest, the numbered channel if there is one, such as digital radio block 12C, and a link to the regulator's page. The bands of the plan stand in the same tree as the others, by kind and by the alphabet; a name or a frequency finds one, and the tree keeps the branches you opened. A click tunes there and opens a view, and **Edit this view** shows the script the view was made into.

## What it does not do

It says what a frequency is given to, not who is on the air. It holds the Czech plan only. The conditions of a licence stay on the regulator's page, which itself is a simplified presentation of the binding plan.

## Evidence

- test: the frequency plan says what the tuned frequency is for, and opens any band it names
- test: a band is found by its name or its frequency, and the tree remembers what a hand opened
- test: test/allocations.test.mjs
- test: the_official_plan_is_whole_and_every_name_it_uses_is_there
- doc: **Knows what every frequency is for.**
- explained: Name, 446 or 148-150
- ui: plan
- opens: ?f=124.000&sr=8&m=am&listen=124.45
- module: native/allocations/lib.rs
- module: src/allocations.js

## Existence

- api_mcp: not applicable, the plan is one static file the Pages serve as JSON at api/allocations/cz.json; a program reads the file whole, and no route or tool answers for one frequency yet
