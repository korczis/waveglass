---
schema: adr/v1
id: adr-0022
kind: adr
title: The next big step is a recorded experiment, from the samples to the decoded value and back
status: accepted
date: 2026-12-26
tags:
  - iq
  - recorder
  - replay
  - decoders
provenance:
  origin: authored
---

# ADR 0022: a recorded experiment comes first

- Input: a product proposal of 2026-12-26, written against revision 1354f64.
- The owner decided the same day: once the open pull requests have landed, the recording of IQ over the Rust core comes next,
  before the plan of the scanner and not beside it.
- Amends: the order in `docs/consensus/2026-12-26-scanner/decision.md`. Its core, its crates and its
  rules stand; its slices 3 to 6 follow the slices below.

## Context

A short transmission is over before a person reacts. Today it is gone: the recorder keeps at most 10 s
of demodulated sound and no IQ. What a decoder rejected is gone too. A burst becomes a reading only when
exactly one protocol answers (`native/devices.rs`), so a burst that several answer, or none, leaves
nothing to look at.

Other programs already have many receivers, decoders, plugins, a web page or an IQ viewer. One path
through all of it, open to inspection and to repetition, is what waveglass can add.

## Decision

**One path is finished before a second is begun:** catch a transmission of an unencrypted 433 MHz
sensor, go back in time, open the message, see which samples made each value, change the decoder, compare
on the same samples, save, and let somebody without a radio come to the same result.

| Slice | What lands | Done when |
|---|---|---|
| 1 | `Block` in `spectrum-core`: source, first sample's number, rate, centre, format, epoch, and a gap said aloud | the same blocks give the same decisions native and in wasm |
| 2 | A bounded ring of the channel's IQ, a cut with time before the event, SigMF export and import | a saved cut opens with no radio, and gives the same messages |
| 3 | The inspector: value, bits, frame, checks, pulses, samples; the unknown and the ambiguous are kept, with the reason | every value shown leads to its samples |
| 4 | The experiment: samples, decoder and its version, parameters, notes and results in one file | another computer repeats the result |

After these: several receivers in one window, then an interface for other people's decoders and panels.

**Rules**

- **The channel first, the whole band later.** The receiver's channel is 400 kS/s in 16 bits, 1.6 MB/s or
  96 MB a minute. An RTL-SDR's whole 2.4 MS/s in 8 bits is 288 MB a minute and a HackRF's 8 MS/s is
  960 MB. The ring has a bound in bytes, and the page says how far back it reaches.
- **A gap is data.** Lost samples and every retune are in the record. Nothing is joined over them.
- **No percentage of certainty.** The scanner's ladder of words stands: measured, allocated, shaped,
  decoded. A frequency or a pulse pattern alone names no model of a device.
- **Rust for samples, Rhai for rules.** No script runs per sample.
- **Real recordings stay with their owner.** Tests and examples in this repository are synthetic. A
  recording leaves the computer only when its owner sends it.
- **Each slice** comes with tests in a real browser, a benchmark, a proof where there is something to
  prove, both languages, and an operation in the API and MCP.

## Consequences

- The wide sweep and the new axis of the scanner wait. The ledger that is already in pull requests lands.
- Slice 1 needs #65, #69 and #78 on the trunk, so those land first.
- `Block` is the primitive the scanner's council described; it is defined once, for both.
- SSB and CW, a graph editor, a catalogue of plugins and more kinds of radio are not begun before slice 4.
- Not taken from the proposal: its targets for latency and stability are goals to measure against, and
  none is claimed here.

## Found on the way

- `GSM 900` and `Wi-Fi 2.4 GHz` stand in the list of bands with a mode beside them (NFM, WFM), as if they
  could be listened to. The list should say what can be received, watched and decoded.
- The WebUSB path has no recorded run with a real HackRF.

## Since

- **Receivers of sidebands came before slice 4.** SSB was not to begin before it. Slice 4, the experiment in
  one file, is not built, and the receivers of the sidebands and of PSK, QAM and APSK are in use as of
  2026-12-30 (ADR 0032).
- A radio can be given a scan as its job (ADR 0028).
