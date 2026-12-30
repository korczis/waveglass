---
schema: adr/v1
id: adr-0032
kind: adr
title: A demodulator says what it gives, and the menu and the panes follow from it
status: proposed
date: 2026-12-27
tags:
  - receiver
  - ui
  - extension
provenance:
  origin: authored
---

# ADR 0032: a demodulator says what it gives, and the menu and the panes follow from it

- Input, the owner on 2026-12-27, about CB radio at the home receiver: why CB cannot be decoded, why the menu
  of demodulations is empty while algoglyph has them, and that the demodulators and their panes are to be
  discussed with several AIs and settled "systemove a spravne".
- Discussed the same day with the sessions that write the receivers, the 433 MHz decoders, the recognition of
  modulations and algoglyph's DSP, and with one independent local model (gpt-oss 20b).
- Builds on ADR 0026 (receivers are profiles) and ADR 0029 (a frequency leads to a module).

## Context

Measured on production on 2026-12-27:

- The page offers four profiles: broadcast FM, narrow FM, AM and the spectrum alone. "more…" holds one item.
- The pinned revision of algoglyph, `52e2b958`, is older than its list of live receivers
  (`dsp/modem/live.rs`). The later revision has streams for the sidebands and for PSK, QAM and APSK. What
  is keyed on and off is received already, by algoglyph's burst receiver in `native/devices.rs`, but it is not in
  that list and so not in the menu. FSK, which many small devices send, has no live receiver.
- The step was laid from zero. None of the 80 CB channels is a multiple of 10 kHz, so none could be reached
  with an arrow or a click on the spectrum.
- A band names one mode, though CB carries FM, AM and SSB. A band lists its panes by hand.
- The page does not say why nothing is heard: no signal, a receiver beside the channel, a wrong receiver, or
  lines of local interference.

## Decision

1. **One contract, the one that exists.** `native/profile/blocks.json` says what a block takes and gives. Its
   outputs get further domains: `runs` (pulses and gaps in microseconds), `symbols`, `bits`, `frames` and
   `picture`. Rate, width, parameters and limits of a receiver are read from algoglyph's list, not typed again.
   A default that was measured (a squelch of 4 dB in FM, 2 dB in AM) stands in the profile's manifest, with the
   measurement named beside it.
   A burst is `{ hz, runs, at }`. `runs` is flat, in microseconds, mark and space in turn, a mark first. Of a
   carrier keyed on and off the last run is a mark too, since the silence after it is no run; of two tones it
   may be either. `at` is in seconds from the first sample of the stream;
   who joins several streams adds when each began, not the block.
   There is no second form. A soft bit is positive for mark, and 1 for a clean symbol.
   algoglyph's list says the domain of every row, so the menu knows it before the receiver runs.
2. **An output carries its time, and its state where it has one.** Symbols, bits and frames are `searching`,
   `locked` or `lost`; runs have no state. Without a lock no pane shows points as if they
   were symbols. Audio has its squelch, open or shut, with the reading and the threshold. A gap in time is
   said, so nothing is joined over it.
3. **A pane belongs to a domain of output,** not to a demodulator, since one may give several. Audio brings
   the level, the squelch and the waveform; symbols the constellation, the eye and the symbol rate; runs and
   frames the table of what was read, with the unread under it. A module adds panes, it does not repeat these.
4. **The menu is derived.** First what is used at the frequency, then everything algoglyph has. What cannot be
   chosen is found by the search of the menu, with its reason: no live stream yet, or this radio's rate is too
   low for it. The live ones stand first, so a phone does not show rows that cannot be pressed.
   The list is read from the program that will run the receiver: the server's answer for its radios, the wasm
   for the page. A link that names a receiver only the other one has keeps the receiver in use and says so.
5. **A segment of a band lists its modes in order, with the reason.** The first is a proposal the reader sees.
   A receiver chosen by hand, or named in a link, is never moved. A shared radio has one tuning for all
   who listen: the proposal is applied only when the person who tunes moves the frequency, never for a
   listener. Where no plan knows the frequency, the answer is one kind, several or
   "unknown", and several are shown as several.
6. **A step goes along the channels.** The grid is a step and the place where it starts, taken from the
   channels of the band (`proofs/Waveglass/Raster.lean`).
7. **A receiver may run beside the one that is heard,** as the decoders of 433 MHz do over the whole band.
   Several decoders may read one output; a burst that fits several stays ambiguous, one that fits none is unread.
   How many may run at once is bounded and measured. When the machine or the browser cannot keep up, those
   beside are dropped first and the page says so; the one that is heard is never dropped.
8. **A gate for a new receiver.** It is live in algoglyph, whose own trial holds it to theory; here it is
   received through our whole chain from a test signal that other code made, measured in the browser and on the
   server, shown in a pane and documented in both languages. An analogue receiver is measured by the signal to
   noise and distortion of its sound. A recording from the air is asked for, and its absence is written down.
   The receivers already in use stay on the page while they catch up.
9. **Nothing here transmits.** No output leads to a transmitter.

## Order of work

| Step | What | Where |
|------|------|-------|
| 1 | Steps along the channels | `fix/steps-follow-the-channels` |
| 2 | The receiver follows the frequency, the derived menu | #126 |
| 3 | USB and LSB, with the newer algoglyph; after them the squelch, AFC and CTCSS | `feature/sideband-landing`, then `feature/algoglyph-main-dsp` |
| 4 | The burst receiver in algoglyph's list, with the output `runs`; then 2-FSK and GFSK as a live stream, the largest gap for an unknown transmitter | algoglyph, from its draft #194, after step 3 |
| 5 | A measurement before any demodulator: occupied width, envelope, bursts, symbol rate | strength, width and shape with algoglyph's `feature/modulation-recognition`; the symbol rate has nobody yet |
| 6 | PSK, QAM and APSK with the constellation and the lock | `feature/symbol-receivers` |
| 7 | "Why is nothing heard", from the measurement of step 5 and the lines of interference (#115); it extends the line that says the squelch is shut, which comes with step 3 | open |

## What is built, on 2026-12-30

Read against the code. The decision stays proposed, because its first and third points, on which the others rest, hold
for symbols alone.

| Point | Built | Not built |
|-------|-------|-----------|
| 1 One contract | the domain `symbols`; the receivers of algoglyph's list with their width, parameters and limits (`native/profile/live.json`) | the domains `runs`, `bits`, `frames` and `picture`; the burst receiver as a block |
| 2 Time and state | symbols say whether they are locked; a voice receiver says whether its squelch is open; a stream says how much was missed | `lost` as a state of its own |
| 3 A pane belongs to a domain | the constellation comes with every receiver of symbols and goes with it | every other pane is still named by the band; the eye |
| 4 The menu is derived | from algoglyph's rows and the radio's profiles, with its state beside what cannot be chosen (`src/modulations.js`) | |
| 5 A segment lists its modes | a receiver picked by hand or in a link stays; what others on a shared radio picked stays | a band names one mode; no answer of one kind, several or unknown where no plan knows the frequency |
| 6 Steps along the channels | `proofs/Waveglass/Raster.lean` and the grid of the band | |
| 7 Receivers beside the one heard | the decoders of devices, which lose what they cannot keep up with and count it (`native/aside.rs`) | more than those; so no bound on their number |
| 8 The gate for a new receiver | not judged here point by point | |
| 9 Nothing here transmits | no output of a receiver leads to a transmitter | |

In the order of work, steps 1, 2, 3 and 6 are done and steps 4, 5 and 7 are open. Of step 7 the lines of interference are
named already (`src/interference.js`). The table below is that of 2026-12-27: since then the sidebands, PSK, QAM up to
64 and APSK are received here.

## What can be received, and what is missing

State on 2026-12-27. "Live" is algoglyph's own list at `5ce83b51`; a mode counts as received here only once
it is on the page and served.

| Mode | algoglyph | Here | Comes with |
|------|-----------|------|------------|
| WFM, NFM, AM | live | received | in use |
| OOK, near 433.92 MHz | burst receiver, not in the list | read by the decoders of devices, no choice in the menu | step 4 |
| ADS-B (Mode S) | a receiver of its own | received | in use |
| USB, LSB | live | written, not landed | step 3 |
| BPSK, QPSK, 8-PSK and their differential and offset-rotated forms (9 rows) | live, gives symbols | being written | step 6 |
| QAM 4 to 64 (4 rows), APSK 16 and 32 | live, gives symbols | being written | step 6 |
| 2-FSK, GFSK | draft | missing | step 4 |
| GMSK, MSK, CPFSK, FSK of 4 and more | not live | missing | nobody yet, after 2-FSK |
| CW as a tone to hear | a kind of OOK there, no tone | missing | next after step 3; a sideband with a narrow filter gives it |
| AFSK (packet radio) | not live | missing | next after step 3 |
| ASK of 4 and more, PAM, PWM, PPM | not live | missing | nobody yet |
| OFDM, CSS, DSSS, FHSS | not live | missing | nobody yet |
| Higher PSK, QAM and APSK, OQPSK | not live | missing | nobody yet |
| DSB, ISB, VSB, PM, sidebands with a carrier | not live | missing | nobody yet |
| BOC and its kin, chirp, FMCW, pulse trains | not live | missing | no receiver to listen with: radar and navigation |

Until a mode is received, the menu names it and says why it cannot be chosen (#126).

## Consequences

- A new demodulator reaches the menu and its panes without a change to the page.
- The contract of blocks grows, so an older server without the new domains is told apart by what it lists.
- A fixed threshold for "no signal" is refused: the levels are uncalibrated, so only a relative measure
  counts: the distance from the measured noise floor, or how far a carrier quiets the noise above the voice.
- A squelch removes the hiss of an empty channel, not a steady line of interference: such a carrier opens an FM
  squelch, rightly by its own measure, and automatic frequency control may settle on it. Step 7 has to name it.
