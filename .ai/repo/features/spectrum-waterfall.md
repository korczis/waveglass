---
schema: feature/v1
id: spectrum-waterfall
kind: feature
title: A live spectrum and waterfall of the band, with the strongest signals marked
short_title: Spectrum and waterfall
headline: See what is on the air around the frequency you tune, as it happens.
summary: Every frame is a Blackman-Harris FFT of the radio's IQ, max-decimated to 1024 bins, with peak hold, a waterfall, the strongest carriers snapped to the channel grid and the frame's RBW, averages and gains written under it.
status: stable
weight: 10
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [dsp, ui]
---

## What it does

It shows the band the radio is tuned to as a spectrum (ECharts) and a waterfall (canvas), lists the signals in view, and labels every level as uncalibrated dBFS. The picture moves about 30 times a second and the waterfall holds 24 seconds at any pace; the panels, names and signals are read ten times a second.

The lower plot can also show the distribution of power by frequency, the maximum and
mean power or a channel's level above the noise floor. Pin a frequency to compare two
channels. Pause to inspect individual spectra from the current span in memory.

## What it does not do

It does not calibrate levels to dBm, and it does not record the spectrum.

## Evidence

- test: station filters, zoom, persistence and paused RF history follow the dial
- test: both charts render at a real width and the waterfall fills
- test: the picture moves three times as often as the panels count, and the waterfall keeps its 24 seconds
- test: a_station_nobody_listens_to_is_named_and_a_smooth_reader_gets_more_to_draw
- test: signals in view list the stations
- test: a_band_is_shown_heard_and_named
- test: two_radios_are_one_server_and_each_answers_for_itself
- example: docs/examples/profiles/one-flat-floor.rhai
- doc: Shows what is there.
- explained: (uncalibrated)
- ui: chart-spectrum
- api: /api/stream
- mcp: spectrum
- opens: ?f=98.000&sr=8&m=wfm
- module: src/waterfall.js
- module: src/rows.js
- module: src/floor.js
