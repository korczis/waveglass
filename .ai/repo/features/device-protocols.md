---
schema: feature/v1
id: device-protocols
kind: feature
title: Sensors, remotes and aircraft described as short records, each with a page of its own
short_title: Device protocols
headline: One file says how a thermometer or a doorbell keys its burst; the decoder, the page, the controls and the tests follow.
summary: A device protocol is one Rhai record of its timing, its frame and what proves a reading. One decoder reads every keyed burst, aircraft have a receiver of their own, the build refuses a record its own example contradicts, and the page of a sensor or a remote lets you build a frame, disturb it and see what the receiver makes of it.
status: stable
weight: 28
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, protocols/README.md]
tags: [decoders, rhai]
---

## What it does

It describes devices that send short bursts at 433.92 MHz: thermometers, hygrometers, weather masts, rain gauges, a soil probe, the contacts of a house alarm, and the chips of doorbells and remotes. On a protocol's page you set the values, slow the clock or damage some rows, and the decoder that runs in your browser says what it still reads, or that too few rows agree.

In the 433 MHz view the Devices tab lists those the radio hears, each with what it last said, its level and its age. algoglyph's burst receiver finds them anywhere in the span; the same Rust runs in the server and in the page.

Two kinds of device can send the same frame. The check in a frame decides where there is one; where nothing decides, the tab names both and shows no value.

When the computer or the radio loses samples, the list says how many times. A transmission is never put together over a gap: the part before it and the part after it are read each for itself (`native/core/block.rs`).

In the ADS-B view it reads the aircraft in sight of the aerial, with algoglyph's Mode S receiver: flight, height, speed, course, climb and place, put together from their messages. The Sky tab draws them around their own middle, each with the way it came.

The Map tab places the same aircraft on a real map, which you can enlarge; a click on one reads its flight, height and speed. The map library is loaded when the tab opens, and the map itself comes from tiles.openfreemap.org.

A recording from a file goes the same way: a Flipper Zero's raw `.sub`, or the samples of HackRF, rtl_433 or URH. Open it in the Devices tab, where it stays in the page, or run `waveglass read`. What a file only claims is shown as a claim.

## What it does not do

Two devices that send at the same moment less than 75 kHz apart are lost to each other. Above 10 million samples a second devices are not read. A device's own number, an aircraft's address included, is never shown or given out. It reads no device that keys its frequency instead of its carrier. The sky and the map are centred on the aircraft and do not know where the radio stands. Without a way to the internet, or in a page a radio serves alone, the Map tab says that it could not load, and the Sky tab shows the same aircraft. It never sends, and it reads no rolling code and no tyre sensor.

## Evidence

- test: every field is read back at both its ends
- test: noise is no device
- test: a Nexus-TH and a Rubicson share a frame
- test: recordings are read from their samples, counted by protocol, and a false reading is counted too
- test: the 433 MHz view names the devices it knows
- test: every protocol's figure sends a frame and reads it back
- test: the Devices tab lists what the simulated devices said, and never their own number
- test: the ADS-B view lists the simulated aircraft and draws them on the sky
- test: a recording from a file is read in this page, from pulses and from samples
- test: the ADS-B band shows a Map tab
- test: test/map.test.mjs
- test: a record of Mode S is proven by its frames
- test: a HackRF on USB hears the devices of the band, read in this page
- test: a block lost on its way is said, and the devices are heard on
- test: a_gap_is_said_and_no_transmission_is_put_together_over_it
- doc: **Device protocols as records.**
- explained: Those heard stand in the Devices tab
- ui: band-devices
- api: /api/protocols
- mcp: devices
- opens: ?f=433.920&sr=2&m=nfm
