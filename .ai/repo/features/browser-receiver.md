---
schema: feature/v1
id: browser-receiver
kind: feature
title: Move the receiver from the server into the page, as algoglyph wasm in a Web Worker
short_title: Demodulate in the browser
headline: Let your own browser demodulate the station while the server only sends the channel.
summary: rx=browser makes the server send the listened channel at the receiver's rate as 16-bit IQ; a Web Worker runs the same algoglyph receiver compiled to wasm and the page plays what it returns, falling back to the server when a broken stream does not come back after three more tries.
status: stable
weight: 90
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, docs/consensus/2026-12-14-browser-receiver/decision.md]
tags: [dsp, receiver]
---

## What it does

It runs the receiver in the page, shows its share of real time and the IQ rate, and reopens a broken stream.

## What it does not do

It does not move the spectrum: the server still computes the frames.

## Evidence

- test: this browser demodulates the server's channel
- test: a broken IQ stream is opened again
- test: a_browsers_channel_is_the_station_at_400_ks
- doc: ### Demodulate in the browser
- explained: Where the receiver runs
- ui: rx-browser
- api: /api/iq
- mcp: receiver
- opens: ?f=98.000&m=wfm&listen=99.1&rx=browser

## Existence

- deployed: not applicable, it needs a waveglass server to send the channel and the public Pages serves no server; CI runs it in Chrome against the simulated server before every deploy
