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

Every block of sound carries the number of its first sample, so the page knows what the line lost. It asks the radio for it again, also over the internet, and puts it where it belongs. What the radio no longer has is silence of its length; of a gap longer than ten minutes only the length is told. The page counts the gaps while it records and afterwards, and a WAV or a FLAC has a mark on each, on the first ten thousand at most. When you end it, the page asks the radio at which number it stands, and the recording goes on to that sample. The page says "Exact" only of a WAV or a FLAC in which every sample is the next one by its number, up to the one the radio confirmed. A change of station, a radio started again or another connection begins another part: the file goes on, and the page and the file say how many parts it has. Where the radio does not confirm the end, they say that the end is not proven; a retune or a restart while it is asked is enough for that.

## What it does not do

It records no IQ: a server gives the last seconds of the channel as samples at `/api/recording`. The recording stands in the browser until you save it, so its length ends where the room for this site ends, and closing the page loses it: the page asks first.

The radio keeps the last minute of its sound, in memory and only while somebody listens; a longer pause of the line, or a connection that had to be made anew, stays a gap. When you stop listening or choose another radio, what is still missing is asked for during five seconds more, and what has not come by then is a gap. A radio with an older program sends no numbers, and then the page says that it does not know what was lost. Where your browser demodulates the channel of a server, nobody can confirm the end, so such a recording is never called "Exact".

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
