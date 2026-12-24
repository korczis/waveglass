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

It never transmits: no code path sends anything to the air.

## Evidence

- test: a signal click tunes the dial, Space plays the station
- test: NFM: the PMR station plays its 1000 Hz tone
- test: AM: the airband station plays its 700 Hz tone
- test: test_recovers_the_station_tone
- test: test_narrowband_fm_recovers_the_pmr_tone
- test: test_am_recovers_the_airband_tone
- doc: **Listens.**
- explained: Wideband FM: broadcast radio
- ui: mode-group
- api: /api/audio
- mcp: listen
- opens: ?f=98.000&m=wfm&listen=99.1
