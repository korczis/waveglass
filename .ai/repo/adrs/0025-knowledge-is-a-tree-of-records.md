---
schema: adr/v1
id: adr-0025
kind: adr
title: What is known of modulations and signals is a tree of small cited records, completed by laws
status: accepted
date: 2026-12-26
tags:
  - knowledge
  - rhai
  - architecture
provenance:
  origin: authored
---

# ADR 0025: knowledge is a tree of records

- Inputs: the owner's order of 2026-12-26: a knowledge base "derived, infered, dynamic, generic,
  generated, data driven" of signals, ranges, protocols and modulations, "kazde by melo mit vlastni page
  v academic paper quality, integrated, linked", "design by contract, idealne rust rhai plugins", able to
  serve "jako data files pro generovani dalsich napr decoderu, ui", "hierarchicky, nejakou konvenci,
  hodne granularni, dry, composable", "at to ma nejaky rad, zanoreni, razeni".

## Context

The site explains bands, stations, device protocols and the stages of the receiver. It says nothing of its
own about what GFSK or AIS is, and numbers such as a deviation stand in code and prose without a source. A
page written by hand is read once; a decoder cannot be made from it.

## Decision

- **One file to a thing, in Rhai**, under `knowledge/`. The folder is the hierarchy, `index.rhai` is the
  family. A record never names its parent and has no number in its name.
- **Every fact is cited** with its source, the place in it and the words. What was not found is a gap.
- **A vocabulary** says once what a key means and its unit, so that a program can read any record.
- **Families share.** A key that `inherits` goes down the tree and from a modulation to a signal.
- **Laws are plugins.** A file in `laws/` computes a fact from others or contradicts a stated one. It is
  registered by being there. The rounds end, and end closed (`proofs/Waveglass/Knowledge.lean`).
- **The contract is the types** of `native/knowledge/record.rs` and the checks beside them, in Rust. It
  is run when the file is written and in CI. The sandbox gives a script no file, clock or network.
- **The frequency plan is a witness.** A signal names the uses of the plan it belongs to, and is refused
  when it does not lie there.
- **A wave is computed, not drawn.** A record says how its wave is made (`wave`), once for a family;
  `native/waves` makes it, with the modulators of algoglyph (ADR 0002), from the record's own facts. The converter measures it and refuses a record
  whose envelope is not what it claims, and the page draws the same samples from the same code as wasm.
  A number no source gives is named on the page as chosen for the picture.
- **One output**, `server/knowledge.json`, `"schema": "knowledge/1"`. Pages, API, tools and later
  decoders read it and nothing else.

## Rejected

- *One big table.* Two people could not add two things without meeting, and nothing would have a history
  of its own.
- *Markdown with front matter.* The prose would be data and the data prose; units and sources could not
  be held.
- *A `parent` field.* The folder would say one thing and the field another.
- *Numbers in file names for the order.* Every insertion renames its neighbours.

## Consequences

A signal can be added without touching code. A decoder made from a record must still be proven on samples:
a cited symbol rate is no evidence that a receiver works. Texts are kept in both languages in the record,
because a number and its sentence change together.
