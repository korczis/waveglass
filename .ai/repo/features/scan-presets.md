---
schema: feature/v1
id: scan-presets
kind: feature
title: A scan that goes straight to who transmits, and presets for each band
short_title: Scan and presets
headline: Press A and the dial goes from one transmission to the next, through the whole band.
summary: The scan sees the radio's whole span at once, so it skips the silence, waits for a reply, walks a wide band part by part, and passes over what you skip; the channels a band's plan gives a job, and the stations you kept in it, are one tap or Shift+digit away.
status: stable
weight: 13
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, bands/README.md]
tags: [ui, receiver]
---

## What it does

It tunes to a channel where somebody transmits, stays until 2.5 s after the last word, and goes to the next one above, round and round. From a station that never stops it moves after the band's `stay`: 8 s in broadcast FM, 30 s elsewhere, or what the band's script says. A band wider than the span is walked part by part, muted until something is heard.

## What it does not do

It tunes the shared radio, so everybody who listens to it hears the scan. A tune by anybody else ends it. It remembers what you skip only until the next scan.

## Evidence

- test: seek, scan and presets
- test: it goes to who transmits, waits for the answer
- test: a band wider than the window is walked window by window
- doc: **Scans the band.**
- explained: Go from one transmission to the next
- ui: btn-scan
- opens: ?f=446.100&sr=2&m=nfm
- module: src/scanner.js
- module: src/tuner.js

## Existence

- api_mcp: not applicable, the scan runs in the page and moves the dial by the same tune an agent calls; an agent scans with the tools spectrum and tune (row Agents)
