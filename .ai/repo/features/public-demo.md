---
schema: feature/v1
id: public-demo
kind: feature
title: A simulated band in the browser, where algoglyph's transmitter puts invented stations on the air
short_title: The public demo
headline: Try the whole radio on the public page, with real signal processing and no hardware.
summary: The stations of sim/stations.json go on the air as IQ through algoglyph's transmitter and algoglyph's receiver demodulates them, both as wasm in a Web Worker, so the page stays free and a background tab keeps playing.
status: stable
weight: 120
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, docs/consensus/2026-12-14-browser-dsp/decision.md]
tags: [dsp]
---

## What it does

It runs the page with no server, labelled SIMULATED everywhere, from the same stations the server's simulator and CI use.

## What it does not do

It plays no recording of a real place: every station is invented.

## Evidence

- test: demo: the air runs in a Worker
- test: its_stations_stand_where_they_are_declared_and_an_empty_band_has_only_noise
- doc: The public demo has no radio
- explained: No receiver is attached to this page
- ui: demo-banner
- opens: ?f=98.000&m=wfm&listen=99.1
- module: src/demo.js

## Existence

- api_mcp: not applicable, the demo is the static page with no server behind it, so there is no HTTP route; agents reach its radio through the page's WebMCP tools (row Agents)
