---
schema: adr/v1
id: adr-0011
kind: adr
title: Aircraft are devices of one more kind of keying, read by algoglyph and kept in the same table
status: accepted
date: 2026-12-25
tags:
  - decoders
  - architecture
  - privacy
provenance:
  origin: authored
---

# ADR 0011: aircraft are devices

## Context

- Inputs: ADR 0009 and 0010; the owner's orders of 2026-12-25: every band has "its own view composed of
  generic reusable components", with "context / domain specific decoders/components"; algoglyph's Mode S
  receiver (its pull request 171).
- Measured by `cargo bench --manifest-path native/Cargo.toml`: with fifty aircraft in sight, how many of
  their messages are read, how many aircraft stand in the table, and the share of one core it takes.

## Decision

1. `radio.kind` of a protocol record says who reads it. `ook` is the record's own timing and frame;
   `mode-s` is algoglyph's receiver, since the standard fixes its timing and its parity. Such a record
   names its fields and gives whole frames as its example.
2. The table, the API, the MCP tool, the `devices` panel and the protocol pages are those of ADR 0010.
   An aircraft says a part of itself in each message, so a new part adds to what is known. After a minute
   of silence it starts over.
3. The example's frames become pulses in the build. The simulated radio and the demo send them as they
   send a thermometer's, and the build reads them back with the page's own receiver before it takes the
   record.
4. The 24-bit address of an aircraft stays inside the module, as every device's own number does. Its
   flight and its place are shown: it broadcasts them to be read. They do tell roughly where the radio
   stands, to whoever may watch the radio, as the names of its FM stations do. Nothing records them.
5. The map of the `sky` panel is centred on the aircraft and never on the radio, whose place it does not know.

## Consequences

Another standard with a receiver of its own (AIS, POCSAG) is one more kind here and one more record. The
receiver needs 1 MHz between 1090 MHz and the edge of the span, and hears nothing above 10 million
samples a second. The table keeps 64 devices, so a sky fuller than that loses those heard longest ago.
