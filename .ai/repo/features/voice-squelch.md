---
schema: feature/v1
id: voice-squelch
kind: feature
title: Hear a voice channel only while somebody speaks
short_title: Squelch and carrier following
headline: An empty voice channel is silent, a transmitter off its frequency is followed, and the tone that names a group is read.
summary: Narrow FM and AM open when a signal quiets the noise above the voice, whatever the gain; narrow FM follows a carrier up to 2.5 kHz beside the dial and names the CTCSS tone under it; a rule of your own can decide instead.
status: stable
weight: 22
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, profiles/README.md, .ai/repo/adrs/0026-receivers-are-profiles.md]
tags: [receiver, squelch]
---

## What it does

The receiver reads the noise above the voice and stays silent until a signal quiets it. The page says that it is silent and why, and one button opens it. A handheld that is off its frequency is followed, and the low tone it sends to name its group stands beside the signal.

## What it does not do

Silence does not mean that nobody is there: a voice under about 4 dB over the noise is shut out too. A steady line about 5 kHz beside a station can keep it shut, and a strong neighbour 10 kHz away can open it. The measured limits are in the guide to the profiles.

## Evidence

- test: an empty voice channel is silent, says why, and is opened by hand
- test: a handheld off its frequency is followed and heard, and the tone under its voice is named
- test: a_neighbour_does_not_pull_the_channel_to_itself
- test: a_squelch_is_silent_in_noise_and_opens_for_a_voice
- example: docs/examples/profiles/only-our-group.rhai
- doc: **Is silent while nobody speaks.**
- explained: Silent: the squelch is shut
- ui: btn-unsquelch
- api: /api/profiles
- mcp: receiver_apply
- opens: ?f=446.100&sr=2&m=nfm
- module: native/voice.rs
