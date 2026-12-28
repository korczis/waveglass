---
schema: adr/v1
id: adr-0024
kind: adr
title: The protocol decoder is one file for each coding, check and step
status: accepted
date: 2026-12-26
tags:
  - decoders
  - structure
provenance:
  origin: authored
---

# ADR 0024: the decoder is one file for each part

- Inputs: the owner's order of 2026-12-26 to bring over what rtl_433 and dump1090 read, with all features,
  as a hierarchy with one file a module in Rust and Rhai; ADR 0009, ADR 0020.

## Context

One file of 688 lines read every record. It knew one coding, pulse and gap pairs, and three checks. Many of
the devices still open key their bits in Manchester code or as plain bits, and prove a frame by an exclusive
or, a digest, a parity or a reflected CRC.

## Decision

- `native/rhai/protocol/` has one file for each concern: `bits`, `frame`, `coding/` (how bits stand on the
  air), `check/` (what proves a row), `field` (what bits say), `burst` (what a burst is), `encode`.
- A coding is a file in `coding/` and a line in `Coding::of`; a check is a file in `check/` and a line in
  `proof`. Each has its test beside it, a figure in `native/bench_protocol.rs` and a proof in `proofs/`, or a
  reason why there is nothing to prove.
- Codings of one clock share `coding/cells.rs`. They have no mark, so a record states the bits before its
  frame (`frame.after`) and must carry a check.
- The encoder says where the rows and bits of its burst stand, so the page draws a coding it does not know.
- Pins of three states (PT2262, Holtek 3^18) are read from the bits of a row, in `states.rs`, and are
  no coding: their pulses are those of `coding/pairs`, and only the meaning of two bits is new. `line.open` says which mixed
  pair is an open pin, and the other makes the row nobody's. It holds for the fields of pins alone, because
  Holtek sends that very pair twice as its sync. A field states what each state is as a digit; a field with a list says
  which of its numbers the bits are, for switches where one pin of four is low.
- A chip and the brands that use it are records of their own and rivals of each other and of the EV1527. A brand is never
  put before its chip for having more constants: a burst of theirs is open, as ADR 0020 asks, and that costs the
  names of 3.2 percent of the EV1527 codes, which were certain before and are open now.
- What is written here is written from the rules themselves. No code, table or layout of a GPL decoder is taken.

## Alternatives rejected

- One decoder for each device, as rtl_433 has: a new device would be new code, against ADR 0009.
- A script for each coding in Rhai: a burst is weighed by every record, and Rust does that in microseconds.

## Consequences

Records written before read as they did: the old and the new decoder gave the same answer to 33,216 bursts
made from the records and damaged at random. Devices that key their frequency still wait for a receiver of
FSK bursts in algoglyph. A clock that is more than about two percent off is not followed in a line of cells.
