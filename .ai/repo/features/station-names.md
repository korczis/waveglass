---
schema: feature/v1
id: station-names
kind: feature
title: Every strong station by its name, also the ones nobody listens to
short_title: Station names
headline: See which stations are on the air before you tune to them.
summary: A second receiver on the server reads the RDS of the band's strong stations in the background, one after another; a name counts once it has stood, and the signal list, the spectrum, the card on the dial, the memories, the API and the MCP tools read it from one store.
status: stable
weight: 25
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [receiver, ui]
---

## What it does

It names the FM stations in the tuned band from their RDS, whether or not anyone listens to them, and keeps the list steady: a signal that fades for a moment keeps its row, one that wavers keeps it longer each time it comes back, and readings change twice a second. The board of stations stands by name, by frequency or the strongest first. Between two stations the page is silent until the new one is there.

## What it does not do

It guesses no name: a station that sends no RDS, or too weak a signal to read it, shows its frequency. The background receiver runs on the server only, and not at 16 or 20 MS/s, where it would cost more than half a processor core; a radio on USB names the station you listen to.

## Evidence

- test: stations by name: the list, the spectrum and the card read one name
- test: nothing jumps or flickers
- test: the board of stations stands by name
- test: between two stations it is silent
- test: it_names_a_station_nobody_listens_to
- test: a_station_that_scrolls_keeps_the_name_it_shows_most
- doc: **Names the stations.**
- explained: Pick a station from the list or the spectrum
- ui: signals-list
- api: /api/stream
- mcp: peaks
- opens: ?f=98.000&m=wfm&listen=99.1
- module: native/stations.rs
