---
schema: feature/v1
id: recorder
kind: feature
title: Record what you hear, for as long as you like, in the format you choose
short_title: Recorder
headline: Record a station with one key, for a second or for hours.
summary: R starts and ends a recording of the demodulated audio, 48 kHz stereo, with no limit of its own; the arrow beside the button chooses WAV, FLAC, Opus, AAC or a 32-bit float WAV, and a WAV opens in the OSCILLA analyser.
status: stable
weight: 70
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [record]
---

## What it does

It records the audio the page plays until you end it, over changes of station too, and names the file by frequency, mode and time. WAV and FLAC are exact, and FLAC is written by the page itself; Opus and AAC are the encoders of your browser, so the menu offers those it has. A format is one record in `src/recorder.js`: push your own into `WaveglassRecorder.FORMATS` and it is in the menu. Programs take the same audio from `/api/audio` and the `listen` tool describes it.

## What it does not do

It records no IQ: a server gives the last seconds of the channel as samples at `/api/recording`. The recording stands in the browser until you save it, so its length ends where the room for this site ends, and closing the page loses it: the page asks first.

## Evidence

- test: R records a WAV clip
- test: the arrow beside Record offers the formats
- doc: **Records what you hear.**
- explained: Record what you hear, for as long as you like
- ui: btn-record
- api: /api/audio
- mcp: listen
- opens: ?f=98.000&m=wfm&listen=99.1
- module: src/recorder.js
- module: src/flac.js
