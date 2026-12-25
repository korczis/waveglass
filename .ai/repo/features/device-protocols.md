---
schema: feature/v1
id: device-protocols
kind: feature
title: Sensors and remotes described as short records, each with a page that sends a frame and reads it back
short_title: Device protocols
headline: One file says how a thermometer or a doorbell keys its burst; the decoder, the page, the controls and the tests follow.
summary: A device protocol is one Rhai record of its timing, its frame and what proves a reading. One decoder reads them all, the build refuses a record its own example contradicts, and each page lets you build a frame, disturb it and see what the receiver makes of it.
status: stable
weight: 28
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, protocols/README.md]
tags: [decoders, rhai]
---

## What it does

It describes devices that send short bursts at 433.92 MHz: thermometers of the Nexus-TH family, and the EV1527 chip of doorbells and door contacts. On a protocol's page you set the values, slow the clock or damage some rows, and the decoder that runs in your browser says what it still reads, or that too few rows agree.

## What it does not do

The radio does not yet decode these devices on the air: it needs a burst detector, which comes to algoglyph first. It never sends, and it reads no rolling code and no tyre sensor.

## Evidence

- test: every field is read back at both its ends
- test: noise is no device
- test: the 433 MHz view names the devices it knows
- test: every protocol's figure sends a frame and reads it back
- doc: **Device protocols as records.**
- explained: each page builds a frame and reads it back
- ui: band-devices
- api: /api/protocols
- mcp: entity
- opens: ?f=433.920&sr=2&m=nfm
