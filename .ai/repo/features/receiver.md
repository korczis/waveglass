---
schema: feature/v1
id: receiver
kind: feature
title: Listen in wideband FM, narrowband FM and AM, demodulated by algoglyph
short_title: WFM, NFM and AM receiver
headline: Hear broadcast FM, PMR and airband from the very samples the spectrum shows.
summary: algoglyph's dsp kernels bring the channel to the receiver's rate in polyphase stages, demodulate it in the chosen mode and resample it to 48 kHz stereo PCM, played through an AudioWorklet.
status: stable
weight: 20
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0002-dsp-in-algoglyph.md]
tags: [receiver, dsp]
---

## What it does

It demodulates the channel you listen to in WFM, NFM or AM and plays it; the tests hear each mode's tone.

## What it does not do

It never transmits. What can transmit is a Flipper Zero of your own, in a view of its own.

## Evidence

- test: a signal click tunes the dial, Space plays the station
- test: NFM: the PMR station plays its 1000 Hz tone
- test: AM: the airband station plays its 700 Hz tone
- test: every_mode_gives_the_tone_its_station_sends
- test: every_rate_a_radio_offers_works_in_blocks_of_any_size
- doc: **Listens.**
- explained: what this radio receives can be chosen
- ui: mode-group
- api: /api/audio
- mcp: listen
- opens: ?f=98.000&m=wfm&listen=99.1
