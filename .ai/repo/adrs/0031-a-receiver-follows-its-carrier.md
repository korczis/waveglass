---
schema: adr/v1
id: adr-0031
kind: adr
title: A receiver of speech follows its carrier, and says what it hears
status: accepted
date: 2026-12-27
tags:
  - dsp
  - receiver
  - ui
provenance:
  origin: authored
---

# ADR 0031: a receiver of speech follows its carrier, and says what it hears

- Input, the owner's order of 2026-12-27: "napr toto musi umoznit vyber kterekoliv zz modulaci, umoznit nastavit
  modulation specific params a produkovat pri spravnem nastavni slysitelny srozumitelny output/zvuk", and "tohle je
  nejkritictejsi cast a srdce celeho projektu, tohle se musi udelat a odtestovat co nejvic".
- The owner's answers the same day (AskUserQuestion, session 7a806c11, about 09:00):
  - "Smí se program na domácím počítači aktualizovat?" Answer: "Ano, po zelených testech (Recommended)": as soon as
    the new version is on main and the tests pass, with the old one kept aside for going back.
  - "Které rádio smím k testům používat?" Answer: "RTL-SDR (Recommended)": live tests may retune Home RTL-SDR,
    receive only; Home HackRF stays with the owner.
- Builds on ADR 0026 (receivers are profiles). DSP stays in algoglyph; here its calls are bound to parameters.

## Context

Only broadcast FM could be understood on a real radio. A sweep of the oscillator's error (1 kHz tone, carrier 30 dB
over the noise in 12 kHz) showed why the tests had not seen it: broadcast FM keeps 63 dB up to 9 kHz off the dial,
narrowband FM falls from 33 dB to 19 dB at 4 kHz and is lost at 6 kHz. The simulator always sends exactly on
frequency. A radio's crystal is off by some parts in a million: 10 ppm is 0.3 kHz on CB and 4.5 kHz at 446 MHz.

The offset does a second harm. It stands in an FM detector's output as a constant, 1.2 of full scale at 3 kHz with a
deviation of 2.5 kHz, and the 16-bit sound clips the speech on it.

waveglass was built on an algoglyph of 2026-12-25, which had no squelch, no AFC and no CTCSS. Its main got them a day
later.

## Decision

1. The narrowband FM and the AM receiver take `squelch` and `afc`, narrowband FM also `ctcss`. They are parameters
   of the blocks in `native/profile/blocks.json`, so the page, the link, HTTP, MCP and a memory have them without a
   list of their own. Their defaults stand there and are measured.
2. The squelch reads the noise above the voice, not the strength, so the gain does not move it. It is on by default;
   where it silences the sound the page says so and offers to open it, since a weak station may still be understood.
3. The AFC follows a carrier within a bound the reader sets, 0 holds the channel on the dial.
4. The settings open beside the list of receivers. There is one set of controls, which moves there and back. A
   station is kept with its receiver's settings, and a recall brings back those the radio has.
5. A station says whether its receiver was picked by hand. Picked, the receiver comes back with every setting. Kept
   under Auto, the frequency says the receiver, as everywhere under Auto, and only the settings moved off its own
   were kept and come back with it. A station kept before this says neither: a receiver other than the frequency's
   own was picked.
6. A recall turns no switch that puts a voltage on the antenna. It says which was on when the station was kept.

## Consequences

- A radio whose program is older has none of these settings, and its page shows none of them, until it is updated.
- An offset beyond about 6 kHz is still lost. Above 1 GHz a correction of the radio's own error, in ppm, is needed
  as well; it is not part of this decision.

## Evidence

- `proofs/Waveglass/Memories.lean` and `test/memories.test.mjs`: a station kept again stands there once, with the
  settings it has now, and no other is touched; a recall brings the receiver of decision 5, after which the page
  asks for no other one there, every setting as it was, and no value the radio refuses
- `test/profiles.cjs`: the settings opened, set, kept, reset and recalled in a real browser
