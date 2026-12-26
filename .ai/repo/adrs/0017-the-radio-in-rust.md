---
schema: adr/v1
id: adr-0017
kind: adr
title: A radio is a process of the one Rust program, and SoapySDR is loaded when it is needed
status: accepted
date: 2026-12-26
tags:
  - architecture
  - rust
  - receiver
provenance:
  origin: authored
---

# ADR 0017: the radio in Rust

## Context

The server that keeps several radios (ADR 0015) started a Python process for each of them, so it needed Python,
NumPy, SciPy and SoapySDR's Python binding, and the receiver crossed from Python into Rust for every block. The
owner's order of 2026-12-26 is to move everything to Rust and Rhai. The contract between the server and a radio's
process was already written down and tested, so the process could be replaced without touching the server's API.

## Decision

1. `native/radio` owns one device and knows no HTTP. `waveglass worker <id> <arguments>` puts it behind the
   radio's own API. `waveglass serve` starts one for each radio, as before; `WAVEGLASS_WORKER` names another program.
2. A device is a `Source`: rates, gains, switches, read. SoapySDR is one, the simulated air is another, and a
   test's fake is a third. A new kind of radio is a new `Source`.
3. SoapySDR is loaded by its C interface when a device is opened, not linked. The program therefore builds and
   runs on a machine without it, and says what is missing only when a real device is asked for.
4. One reader thread takes the samples. The list of other stations and the decoding of devices run beside it, and
   lose blocks rather than hold it up.
5. Each reader has a queue of its own with a bound. What is over goes from the front, so a slow reader loses its
   oldest items and nobody else notices. This is proven (`proofs/Waveglass/Fan.lean`).
6. What a tune may ask is proven too (`proofs/Waveglass/Tuning.lean`): a gain is taken exactly when it is a whole
   step of its stage, and a channel that is let in lies in the band with its filter's edges.

## Alternatives rejected

- **Linking SoapySDR:** the program would not start on a machine without it, and CI has no radio.
- **Threads of the server instead of processes:** a driver that crashes would take every radio with it.

## Consequences

A server of several radios needs no Python. The single-radio program `server/waveglass.py` remains for the parts
that are not ported yet: finding radios by beacon, the web role and the way through a rendezvous.

## Since

- Superseded on 2026-12-26: `server/waveglass.py` is gone. Beacons, the web role and the way through a rendezvous are
  `waveglass bridge`, `waveglass web` and `waveglass remote` (ADR 0012, item 9).
