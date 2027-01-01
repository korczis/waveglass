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

It records the audio the page plays until you end it, over changes of station too, and names the file by frequency, mode and time. WAV and FLAC hold the samples the radio sent; FLAC is written by the page itself. Opus and AAC are the encoders of your browser, so the menu offers those it has, and they hold the sound as it was played. A format is one record in `src/recorder.js`: push your own into `WaveglassRecorder.FORMATS` and it is in the menu. Programs take the same audio from `/api/audio` and the `listen` tool describes it.

Every block of sound carries the number of its first sample, so the page knows what the line lost. It asks the radio for it again, also over the internet, and puts it where it belongs. What the radio no longer has is silence of its length. The page counts such gaps while it records and afterwards, and the file has a mark on each; it says "Exact" only of a recording without one. A retune makes no gap: while the radio settles there is no sound to lose.

## What it does not do

It records no IQ: a server gives the last seconds of the channel as samples at `/api/recording`. The recording stands in the browser until you save it, so its length ends where the room for this site ends, and closing the page loses it: the page asks first.

The radio keeps the last minute of its sound, in memory and only while somebody listens; a longer pause of the line, or a connection that had to be made anew, stays a gap. A radio with an older program sends no numbers, and then the page says that it does not know what was lost.

## Evidence

- test: R records a WAV clip
- test: the arrow beside Record offers the formats
- test: single_losses_and_losses_in_a_row_leave_a_recording_whole
- doc: **Records what you hear.**
- explained: Record what you hear, for as long as you like
- ui: btn-record
- api: /api/audio
- api: /api/audio/again
- mcp: listen
- opens: ?f=98.000&m=wfm&listen=99.1
- module: src/recorder.js
- module: src/whole.js
- module: native/core/sound.rs
- module: src/flac.js
