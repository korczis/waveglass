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

## What it does not do

It does not calibrate levels to dBm, and it does not record the spectrum.

## Evidence

- test: both charts render at a real width and the waterfall fills
- test: the picture moves three times as often as the panels count, and the waterfall keeps its 24 seconds
- test: test_a_smooth_stream_has_two_spectra_between_looks_and_changes_no_other
- test: signals in view list the stations
- test: test_spectrum_snapshot_is_a_frame
- test: test_stream_sends_frames_as_server_sent_events
- doc: Shows what is there.
- explained: (uncalibrated)
- ui: chart-spectrum
- api: /api/stream
- mcp: spectrum
- opens: ?f=98.000&sr=8&m=wfm
