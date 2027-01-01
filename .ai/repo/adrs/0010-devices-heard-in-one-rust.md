---
schema: adr/v1
id: adr-0010
kind: adr
title: The devices heard are one Rust module for the server and the page, and a device's own number never leaves it
status: accepted
date: 2026-12-25
tags:
  - decoders
  - architecture
  - privacy
provenance:
  origin: authored
---

# ADR 0010: the devices heard, in one Rust module

## Context

- Inputs: ADR 0009; the requirements of 2026-12-25: a full database of decoders for 433.92 MHz,
  with panels and views of their own, and Rust in the place of Python for tools and performance.
- Measured by `cargo bench --manifest-path native/Cargo.toml`: how many bursts 12 dB over the noise are
  read, how many are read in noise alone, and the share of one core it takes.

## Decision

1. `native/devices.rs` holds the whole path: algoglyph's `BurstReceiver` finds the bursts anywhere in the
   span, the decoder of ADR 0009 reads them, and a table keeps the last 64 devices with their trend. The
   server loads it through ctypes; the page runs it as wasm, in a Worker for a HackRF on USB.
2. A device's own number stays inside the module. A reading carries its place in the table ("device 3"),
   since a neighbour's thermometer is not ours to name to whoever watches the radio.
3. A burst two records read is no reading: nothing on the air says which of them is right.
4. The simulated radio and the demo send each record's own example, which the build encodes, so what they
   show follows from the records.
5. It runs only where a record has a device in the span, and up to 10 million samples a second. A block it
   has no time for is lost to it and counted; the spectrum and the sound never wait for it.

## Consequences

A new record is heard by the server, the page and the demo without a line of code. The page grows by
about 260 KB. Two devices that send at once less than 75 kHz apart are lost to each other. The table
starts empty when nobody has watched the band for some seconds. `server/devices.py` is glue that goes
when the server is Rust.

## Since

- Superseded on 2026-12-26: `server/devices.py` is gone. The radio calls `native/devices.rs` directly
  (`native/radio/engine.rs`).
- Point 3 no longer holds for every burst that two records read: a check of eight bits or more that holds outweighs a
  frame that has none. What stays open is counted and listed with the names of the records, never with a value (ADR 0020).
- Aircraft stand in the same table, read by a receiver of their own (ADR 0011).
- A burst no record reads is listed by its shape, with the protocols it looks like (ADR 0030).
- A radio whose job is to decode keeps the table filled with no page open (ADR 0028).
