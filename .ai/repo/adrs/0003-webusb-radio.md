---
schema: adr/v1
id: adr-0003
kind: adr
title: The page drives a HackRF over WebUSB
status: accepted
date: 2026-12-14
tags:
  - webusb
  - hardware
provenance:
  origin: authored
---

# ADR 0003: the page drives a HackRF over WebUSB

- Amended by ADR 0016: a HackRF may transmit under its rules. This code only receives yet.
- Inputs: `docs/consensus/2026-12-14-webusb-hackrf/` (brief, codex, deepseek, decision).

## Context

The public page runs a simulator; a real radio needed the Python server, which must own the
HackRF. Chrome and Edge offer WebUSB, and the page already demodulates in a Worker with
algoglyph's receiver (ADR 0002), which plans its decimation for any input rate and takes the
channel's offset.

## Decision

`src/usb.js` speaks libhackrf's vendor requests over WebUSB, receive only, and is a third source
of the page beside the server and the simulator, with the same client interface (`status`,
`tune`, `connect`, `audioSource`). The page computes the spectrum from the 8-bit IQ and posts each
transfer to the Worker, which runs the receiver on the wideband IQ (`feed` plans in `src/dsp.js`).
The radio opens only on a click and closes on one; the permission can be forgotten from the page.

## Consequences

- The public page on GitHub Pages is a complete receiver for anyone with a HackRF One and a
  Chromium browser; no server is needed.
- The radio and the server exclude each other: one program holds the device.
- The browser test cannot attach a real device; it drives a device model (`test/fake-hackrf.js`)
  and the coverage gate counts its lines like any other. No run with a real radio is recorded
  yet; the feature's page says so until one is.

## Since

- Superseded on 2026-12-26: the server that owns the HackRF is the Rust program `waveglass` (ADR 0012).
