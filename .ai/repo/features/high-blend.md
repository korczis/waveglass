---
schema: feature/v1
id: high-blend
kind: feature
title: A weak station stays listenable, as the receiver cuts the treble as far as its noise asks
short_title: High blend for weak stations
headline: A weak station sounds clean rather than hissy, without you touching a tone control.
summary: In WFM the receiver measures the noise above the stereo multiplex, reckons the audio SNR and, below 38 dB, lowers a second-order low-pass just as far as the noise asks; the page shows both numbers.
status: stable
weight: 35
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [quality, receiver]
---

## What it does

It reads the audio SNR of a WFM station and cuts the treble only as far as that SNR requires; `hb=0` turns it off.

## What it does not do

It does nothing in NFM, AM or SSB, whose audio is already band-limited.

## Evidence

- test: WFM shows the receiver's audio SNR and its high blend
- test: a_station_without_a_pilot_has_none_and_the_blend_can_be_off
- doc: **Keeps a weak station listenable.**
- explained: where the high blend cuts the treble
- ui: in-blend
- api: /api/tune
- mcp: receiver
- opens: ?f=98.000&m=wfm&listen=99.1
