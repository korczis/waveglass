---
schema: adr/v1
id: adr-0006
kind: adr
title: A band is a Rhai script, and its view is composed of shared panels
status: accepted
date: 2026-12-25
tags:
  - ui
  - bands
provenance:
  origin: authored
---

# ADR 0006: a band is a Rhai script, and its view is composed of shared panels

- Inputs: the requirements of 2026-12-24: every band has its own view, composed of generic reusable
  components, because each needs a different visualisation; and bands are written in Rhai, configurable,
  extensible, driven by data, by contract and with conventions in the place of configuration.

## Context

The bands were nine rows in `server/mcp.json`: a name, a frequency, a mode and a step. Every band
opened the same page, although broadcast FM is a board of stations, marine VHF a board of numbered
channels, airband a timeline of short calls and 433 MHz a log of bursts.

## Decision

- **One file is one band:** `bands/<id>.rhai` answers a map. Adding a file adds the band to the
  radio, the site, the API and the MCP server. Nothing else lists the bands.
- **Rhai, at the release algoglyph pins.** A channel plan is a rule ("every 25 kHz from here to
  there"), which a script says and a data file can only repeat. Rhai runs in a sandbox: no files,
  no network, no clock, a bound on operations.
- **One interpreter.** `native/rhai` compiled to wasm evaluates the scripts for the build and, in
  the page, for the editor, so a script cannot behave differently in the two.
- **A contract** (`server/band.schema.json`) judges every answer, in the build and in the editor,
  and the build refuses a script that breaks it.
- **Conventions** fill what a script leaves out (`src/bands.js`); a name, a frequency and a mode
  are a whole band.
- **Panels are components** (`src/panels/<kind>.js`), one function each, painted from one derived
  reading of the spectrum (`src/activity.js`). They do not know which band they serve. The build
  puts every file of `src/panels/` and `src/cards/` in the page, so a new one needs no list.

## Consequences

- The radio and the MCP server read the evaluated `server/bands.json`; the server runs no script.
- The interpreter is 2.4 MB, so the page loads it only when the editor opens or this browser keeps
  a changed band.
- A changed script stays in the browser that changed it. It is never read from an address, so a
  link cannot carry a script.
- The panels see what the frames show, ten looks a second. A burst between two looks is missed, so
  the ADS-B and 433 MHz views show a sample of the traffic and not a count of it.

## Since

- As of 2026-12-26 the server still runs no band's script, but it runs Rhai for drivers (ADR 0015) and for
  receive profiles (ADR 0026).
- The interpreter has grown: `src/wasm/rhai.wasm` is about 3.4 MB. It is still loaded only on use.
- The ten looks a second hold for panels drawn from the spectrum. Devices and aircraft are read from the samples
  (ADR 0010, ADR 0011), so the ADS-B and 433 MHz views no longer show only a sample of the traffic.
- The frequency alone finds the band, and a module of one's own can be written in the page and travels as a `.rhai` file
  that its reader opens on purpose (ADR 0029). A link still carries no script.
- The server also runs Rhai for device protocols and their panels, when a radio starts (ADR 0030).
