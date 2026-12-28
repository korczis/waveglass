---
schema: adr/v1
id: adr-0020
kind: adr
title: A reading is weighed by its proof, what stays open is said, and every decoder of others has a kept fate
status: accepted
date: 2026-12-26
tags:
  - decoders
  - evidence
  - licence
provenance:
  origin: authored
---

# ADR 0020: a reading is weighed, and its source is kept

- Inputs: the owner's order of 2026-12-26 for a hierarchical library of decoders around 433.92 MHz that
  only receives; ADR 0009 (a protocol is a record, no foreign code), ADR 0010 (devices heard in one Rust).

## Context

With one thermometer in the library a burst was a Nexus-TH or nothing. The next one showed what that hides:
a Rubicson sends the same 36 bits with a check where a Nexus has its humidity, and 474 of 1201 of its frames
also read as a Nexus, with a humidity nobody measured. The receiver dropped a burst two records read, so the
better record made both disappear. A WH5 and a WH2 share a frame to the last bit, check included, and mean
temperatures 40 degrees apart.

The known collections of such decoders are under the GPL, and the best set of recordings has no licence.

## Decision

- **A reading is weighed.** `examine` says for a burst: valid, ambiguous, partial or no match, with what
  each record made of it. The check in a frame is reported apart from equal rows: passed, failed or absent.
  Checks of eight bits or more that hold outweigh a frame that has none. Shorter ones do not: four bits hold
  by chance in one of sixteen frames of another device. The order of the records never decides.
- **What stays open is said.** An ambiguous burst is counted and listed with the names of the records, never
  with a value, and it changes no device. A recording somebody opens shows what each record would read, side by
  side and under the words that none of them is taken for the right one. A reading that rests on a check of eight bits is not believed when
  it would make a new device of a frame a known device sends.
- **Records that share a frame name each other** in `rivals`. The build refuses a collision no record names.
- **Identity** is the protocol, the number and the channel. A device that sends no number is told by its
  carrier, and the report says so.
- **A field that is not understood is `spare`**, and a value a device does not measure is absent, not zero.
- **Every decoder of the known projects has a kept fate** in `protocols/sources/inventory.json`: whether it is
  for this library, why not, which protocol of ours reads it and how that is verified. It is made from clones
  at pinned commits by a separate step; a build reads it without a network. An alias is no decoder.
- **Facts are measured, not copied.** From an upstream come names, paths, keying and bands. The layout of a
  frame comes from a prose description or from a search over recordings against the readings published with
  them. The recordings stay on the machine that has them; only counts are kept (`protocols/captures.json`).

## Consequences

A record can be right and still show nothing: a WH5 is always open, because a WH2 that lost one pulse looks
the same. That is preferred to a temperature that is 40 degrees off.

The counts say that a record fits the recordings it was measured on. They do not say how it does on others,
and no reading here was yet confirmed with a radio of our own.

Frequency keying is not read: algoglyph's burst receiver takes on-off keying alone, and that is where such a
receiver belongs (ADR 0002). The inventory names each decoder that waits for it.
