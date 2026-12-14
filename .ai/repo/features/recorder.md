---
schema: feature/v1
id: recorder
kind: feature
title: Record what you hear as a WAV, and open it in OSCILLA
short_title: Recorder
headline: Save the last seconds of a station as a WAV file with one key.
summary: R saves up to 10 s of the demodulated audio as a 48 kHz, 16-bit stereo WAV named by frequency and mode, and links to the OSCILLA analyser.
status: stable
weight: 70
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [record]
---

## What it does

It records the audio the page plays; programs take the same audio from `/api/audio` and the `listen` tool describes it.

## What it does not do

It records no IQ and nothing longer than 10 s.

## Evidence

- test: R records a WAV clip
- doc: **Records what you hear.**
- explained: Record up to 10 s of what you hear
- ui: btn-record
- api: /api/audio
- mcp: listen
- opens: ?f=98.000&m=wfm&listen=99100000
