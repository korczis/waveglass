---
schema: adr/v1
id: adr-0033
kind: adr
title: A radio's crystal has one correction, ours, applied where the hardware is tuned
status: accepted
date: 2026-12-29
tags:
  - radio
  - dsp
provenance:
  origin: authored
---

# ADR 0033: a radio's crystal has one correction, ours, applied where the hardware is tuned

## Context

A radio makes every frequency from one crystal, and the crystal is off by a share of itself: a few parts per million
on a good one, tens on a cheap one. At 1 GHz 20 ppm are 20 kHz, more than a narrow channel. Issue #134 asks for one
number per device that puts it right.

SoapySDR has a correction of its own. Its published sources and those of its modules, read on 2026-12-29:

| Module | Its own correction |
|--------|--------------------|
| SoapyRTLSDR | whole parts per million; it moves the converter's clock as well |
| SoapySDRPlay3 | yes, as the frequency component `CORR` |
| SoapyRemote | passes on what the far module has |
| SoapyHackRF, SoapyAirspy, SoapyAirspyHF, SoapyPlutoSDR, SoapyLMS7 | none |
| SoapyBladeRF | none for the frequency; its corrections are of DC and IQ |

A HackRF over WebUSB has no driver at all.

## Decision

- **One way, ours.** `hardware = asked × (1 + ppm / 10^6)`, to the nearest hertz, in `native/radio/source.rs`, the one
  place that asks a device for a centre, and in `src/usb.js` for the radio the page drives itself. The driver's own is
  never set. `limits.ppm.by` says `waveglass`, so whoever reads the status knows who corrects.
- **The sign**: positive when the radio shows a known carrier too high. (librtlsdr's `ppm` has the other sign.)
- **Bounds**: ±200 ppm in steps of 0.001. Cheap crystals stay within about 100 with age and warmth.
- **Everything else is true.** The tuning, the API, links, recordings and decoders hold the frequency that was asked
  for, and nothing there corrects it again. `proofs/Waveglass/Crystal.lean` holds that correcting and reading back
  gives the asked frequency within 1 Hz, that zero changes nothing, and which way the sign goes.
- **The device's number.** The server keeps it by driver and serial number in `<state>/crystals/`, the page by serial
  number in the browser. A device without a serial number has it by the radio's id. A station, a preset, a link and
  what a radio starts with never carry it.
- **Setting it is tuning**: it retunes the radio, so it takes the same right, the same token and the same take-over
  from a job.

## Accepted

Accepted on 2026-12-30 after its text was read against the code: `native/radio/crystal.rs`, `native/radio/source.rs`,
`native/server/crystals.rs`, `src/crystal.js` and `src/usb.js` do what the decision says. The ground is
the owner's clearance of 2026-12-29, "vsichni mate moji max clearance pro vse", recorded with
`majordomus decision` as "what waited for a yes is settled by the workers and reported".
No measurement on a real crystal is recorded in this repository yet.

## What is left as it is

The converter's clock runs off the same crystal and is not corrected. At 100 ppm an 8 MHz band is 800 Hz wider than it
says, at most 400 Hz at its edge, and a tone is a sixth of a cent off. Correcting it would mean resampling every
sample for an error below what is seen or heard.

## Consequences

- Automatic frequency control stays: it follows one station, this puts the radio right for all of them.
- A value proposed from a known carrier may come later. The reader takes it over; nothing sets it by itself.
  `examples/crystal.mjs` reckons it from two frequencies meanwhile.
