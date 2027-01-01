---
schema: feature/v1
id: knowledge-base
kind: feature
title: A knowledge base of modulations and signals, every fact cited, every wave computed
short_title: Knowledge base
headline: What GMSK, AIS or LoRa is, how wide it is and how it looks, each on its own page with its sources.
summary: A tree of small records says what is known of modulations and signals and where it is written. Laws compute and check the numbers, and each page draws the wave of its record.
status: stable
weight: 27
rules: [project.new-code-tested, project.proven-and-measured, fleet.capability-exists-on-every-surface, fleet.every-entity-has-a-page]
docs: [README.md, knowledge/README.md]
tags: [data, rhai, rust, docs]
---

## What it does

Each modulation and each signal is one file in `knowledge/`, and its folder says what it is a kind of. A fact carries its source, the place in it and the words. What a family says holds for all in it, and what a modulation says holds for the signals sent with it. Laws compute what follows and refuse what contradicts them. A page shows the facts, the frame, how to recognise the signal, what is not settled, the references, and a wave computed from the record that you can change.

## What it does not do

It is no decoder: a cited symbol rate is no evidence that a receiver works. The message in a figure is invented, and a number no source gives is named as chosen for the picture. Standards that could not be read are named as gaps, not guessed.

## Evidence

- test: the wave of a modulation and of a signal is computed in the page and says what its record says before and after
- test: test/knowledge.test.mjs
- test: test/wave.test.mjs
- test: test/quotes.test.mjs
- test: test/formula.test.mjs
- test: the API is tried in the page: the navbar leads there, an operation has an address, sends and shows its answer
- test: the_width_is_what_the_books_say
- doc: **Knows how radio works, with its sources.**
- test: the frequency plan names the signals of the knowledge base that are on the air there, and each opens its page
- explained: Learn about
- ui: plan-here
- opens: ?f=161.500&sr=8&m=nfm&listen=161.975
- mcp: entity
- api: /api/entities
- module: native/knowledge/lib.rs
- module: native/waves/lib.rs
