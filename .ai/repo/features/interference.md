---
schema: feature/v1
id: interference
kind: feature
title: Lines that look like interference are told from transmitters, with the reason
short_title: Interference
headline: See which steady lines come from a power supply and not from a station.
summary: A row of five or more lines that is evenly spaced, always there and never wider than a bare line looks like interference; the page, the HTTP API and the MCP tools say so with the spacing, and where the display is too coarse to tell they say that instead.
status: stable
weight: 26
rules: [project.new-code-tested, project.proven-and-measured, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [dsp, ui]
---

## What it does

It watches the lines of the tuned band and looks for a row, as a switching power supply or a USB cable makes one. All of this is asked for together: at least five lines (seven where they stand close together) fit one spacing to within one and a quarter bins of the display, at most one place in five is empty, each line was there in 95 of 100 looks of at least five seconds, held its place, and was not wider than a bare line. Such a line stays on the spectrum and in the list; it says "looks like interference" with its spacing where it would say "on air", and so does the card on the dial. Nothing is hidden: the number beside a band counts the other signals and names these beside it ("1 +8 interference?").

## What it does not do

It does not prove that a line is interference: it sees the spectrum, not the samples, so a very slow keying inside one bin escapes it. Lines on a channel raster of 12.5, 25 or 100 kHz, or of a band in view, are never marked, because control and data channels may be on the air all the time; a supply that happens to stand on such a raster is therefore missed. A named station and a lone carrier are never marked. Where a channel is hardly wider on the display than a bare line, or the row may stand on its band's raster and that is too fine for the display, it says that it cannot tell; outside the bands it knows, the usual rasters count. A scan still stops at such a line.

## Evidence

- test: an even row of bare lines looks like interference
- test: it_judges_an_air_as_the_page_does
- test: a_row_of_bare_lines_is_told_from_stations
- doc: **Tells interference from stations.**
- explained: Lines that look like interference
- ui: signals-lines
- api: /api/stream
- mcp: watch
- opens: ?f=98.000&m=nfm
