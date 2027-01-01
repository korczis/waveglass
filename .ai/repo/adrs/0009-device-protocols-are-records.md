---
schema: adr/v1
id: adr-0009
kind: adr
title: A device protocol is a record in Rhai, composed of levels, read by one decoder; the first block of a flow
status: accepted
date: 2026-12-25
tags:
  - decoders
  - rhai
  - architecture
provenance:
  origin: authored
---

# ADR 0009: a device protocol is a record, read by one decoder

- Inputs: the requirements of 2026-12-25: protocol specific decoders, views and components in Rhai, by contract,
  extensible, hierarchical and composable; and a slow preparation of an architecture like GNU Radio's, a flow of blocks
  where each entity is a module of its own with its documentation, and is registered by being there.

## Context

Known collections of such protocols (rtl_433, the Flipper Zero firmware) hold one hand-written C
function per device, under the GPL. Their code cannot be copied here, and the shape is the wrong one
to copy: most of those functions differ only in numbers.

## Decision

- **A record, not a function.** `protocols/<id>.rhai` answers what a device's burst looks like: how a
  zero, a one and the start of a row are keyed, which bits hold what, and what proves a reading. One
  decoder in Rust (`native/rhai/protocol/`) reads every record, and one encoder writes it back.
- **A symbol is a pulse and the gap after it.** That one shape covers bits told by the gap (PPM) and
  by the pulse (PWM). Another coding is added when the first protocol that needs it is.
- **Levels.** A record is composed: `base("modulation/…")` states the radio part, `base("coding/…")`
  the line, `base("framing/…")` the frame and its checks. The build refuses a level that states a part
  it does not own, more than four levels, and a level that stands on itself.
- **Evidence before a reading.** A frame without a checksum is shown only when at least three rows of
  a burst agree and every value lies in the range its kind allows. The build refuses less.
- **A record proves itself.** Its example must encode to its bits and be read back, and no other
  record may read it. The tests are generated from the records: the ends of every field, a clock 15 %
  off, damaged rows, two rows only, another frequency.
- **What a field means is said once**, in `server/kinds.json`: its unit, range, order and whether it is
  personal. Tables, controls and later the device panel follow from it.
- **Facts from data sheets and descriptions**, each record with its sources. No code is taken over.
- **Both directions, by ADR 0016.** The encoder makes tests and drawings today, and may feed a
  transmitter under that decision's rules. A rolling code may one day be named, never read, stored or replayed. No tyre sensors: they follow
  people.

## Towards a flow of blocks

The parts named here are the first blocks of a flow: a burst detector gives `bursts`, the decoder takes
them and gives `readings`, a panel takes those. A block will be a folder with its record, its README
and its fixture, registered by being there, with typed ports the build can check. Until a third flow
needs other wiring, a flow describes the running pipeline and a test holds the two together; there is no
scheduler and no editor of flows. The receiver stays one block, because it is one compiled chain.

## Consequences

A new device is one short file, and its page, controls, tests, API entry and MCP answer follow. What a
record cannot say needs a new coding or check in Rust, with its own tests. The burst detector belongs to
algoglyph (ADR 0002). ADR 0010 says how the radio uses it.

## Since

- Pairs keyed gap first were added for the HT12E and the HT6P20 (`first: "gap"` in `line`).
- One decoder reads every keyed burst. Mode S has a receiver of its own (ADR 0011).
- The encoder is no longer for tests and drawings alone: it may feed a transmitter, under the rules of ADR 0016.
- Another record may read a record's example when the two name each other in `rivals`; the build refuses a collision that
  no record names. A burst that stays open between them is said to be open, with no value (ADR 0020).
- Bits in Manchester code, plain bits of one clock and pins of three states are read too, and the decoder is one file
  for each coding, check and step (ADR 0024).
- A record of one's own is a folder that the server reads when a radio starts, without a build (ADR 0030).
