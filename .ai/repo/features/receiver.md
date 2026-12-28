---
schema: feature/v1
id: receiver
kind: feature
title: Listen in wideband FM, narrowband FM, AM and SSB, demodulated by algoglyph
short_title: WFM, NFM, AM and SSB receiver
headline: Hear broadcast FM, PMR and airband from the very samples the spectrum shows.
summary: algoglyph's dsp kernels bring the channel to the receiver's rate in polyphase stages, demodulate it in the chosen mode and resample it to 48 kHz stereo PCM, played through an AudioWorklet.
status: stable
weight: 20
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0002-dsp-in-algoglyph.md]
tags: [receiver, dsp]
---

## What it does

It demodulates the channel you listen to in WFM, NFM, AM or one sideband (USB, LSB) and plays it; the tests hear each mode's tone. The sidebands come from algoglyph's list of live modulations: their names, ranges and defaults are read from it, never typed here.

## What it does not do

It never transmits. What can transmit is a Flipper Zero of your own, in a view of its own.

## Evidence

- test: a signal click tunes the dial, Space plays the station
- test: NFM: the PMR station plays its 1000 Hz tone
- test: AM: the airband station plays its 700 Hz tone
- test: a sideband lies on its own side of the dial, and its far edge sets the width
- test: a_sideband_is_heard_and_the_other_one_is_not
- test: the_live_blocks_are_current
- test: every_mode_gives_the_tone_its_station_sends
- test: every_rate_a_radio_offers_works_in_blocks_of_any_size
- doc: **Listens.**
- explained: what this radio receives can be chosen
- ui: mode-group
- api: /api/audio
- mcp: listen
- opens: ?f=98.000&m=wfm&listen=99.1
