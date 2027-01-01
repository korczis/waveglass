---
schema: feature/v1
id: band-views
kind: feature
title: Every band has a view of its own, written as a short script
short_title: Band views
headline: A board of stations, a board of channels, a timeline or a log, whichever the band needs.
summary: Each band is one Rhai script that names its channels, parts and panels; a contract checks it, conventions fill the rest, and shared panels compose the view, which you can change in the page.
status: stable
weight: 27
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, bands/README.md]
tags: [ui, receiver]
---

## What it does

It opens each band with the view that suits it: stations for broadcast FM, numbered channels for marine VHF and PMR446, a timeline for airband, the devices heard for 433 MHz, how busy each carrier is for GSM, the aircraft in sight for ADS-B, the density of the spectrum for Wi-Fi. **Edit this view** changes the script in the page and says which line is wrong. A panel or a card is one file in its folder (`src/panels/`, `src/cards/`): being there puts it in the page. Whole examples of a band, a panel and a card to copy are in `examples/`.

Channels in use side by side each count, and the skirt of a strong station lights no neighbour. One Wi-Fi sender counts once, on its own channel. The log, the last speaker and each channel's share of the time stay while you move within the band; the share is of the time the radio looked at that channel.

## What it does not do

It decodes no Wi-Fi and no phone call: there the panels show who transmits, where and for how long. Panels drawn from the spectrum see ten looks a second, so a burst between two looks is missed; devices and aircraft are read from the samples. A changed script stays in the browser that changed it. Two channels closer than about three bins of the frame (the span over 1024), or a neighbour more than 22 dB weaker right beside a strong one, cannot be told apart: only the stronger counts. A Wi-Fi sender counts once the radio has seen the band without it since the last tuning, in a span of 20 MHz.

## Evidence

- test: every band has its own view
- test: the panels show what is on the air
- test: every band has the card and the controls its script asks for
- test: the cards say what goes on
- test: every channel in use is counted once
- test: script is changed in the page
- test: three keys are a band
- test: a panel and a card no contract names are refused by name
- test: the panel, the card and the band are in the page
- test: a burst seen in one look is written down, and a weak peak is not
- example: examples/bands/cb-radio.rhai
- example: examples/panels/loudest.js
- example: examples/cards/last-call.js
- example: examples/channels.mjs
- doc: **A view for every band.**
- explained: Change it and apply; the view follows at once
- ui: band-panels
- api: /api/bands
- mcp: presets
- opens: ?f=446.100&sr=2&m=nfm
- module: src/bands.js
- module: src/band-view.js
