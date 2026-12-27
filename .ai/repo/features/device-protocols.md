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

It describes devices that send short bursts at 433.92 MHz: thermometers of the Nexus-TH family, the EV1527 chip of doorbells and door contacts, and the HT12E and HT6P20 chips of remote controls. On a protocol's page you set the values, slow the clock or damage some rows, and the decoder that runs in your browser says what it still reads, or that too few rows agree.

In the 433 MHz view the Devices tab lists those the radio hears, each with what it last said, its level and its age. algoglyph's burst receiver finds them anywhere in the span; the same Rust runs in the server and in the page.

When the computer or the radio loses samples, the list says how many times. A transmission is never put together over a gap: the part before it and the part after it are read each for itself (`native/core/block.rs`). The two halves of an aircraft's position are messages of their own, so they are joined over a gap when they came at most ten seconds apart. While the computer is busy elsewhere, up to a second of samples waits for the receiver: 64 MB at 8 million samples a second, for each radio.

In the ADS-B view it reads the aircraft in sight of the aerial, with algoglyph's Mode S receiver: flight, height, speed, course, climb and place, put together from their messages. The Sky tab draws them around their own middle, each with the way it came.

The receiver of aircraft needs 1 MHz of the span on each side of 1090 MHz. The band therefore opens at the centre the radio's sample rate allows, and where you tune away from it, the Devices tab, the HTTP API and the MCP tool say between which frequencies the centre may stand. A frequency typed in the tuning field, a memory and a link end where aircraft are read too; the centre field of the radio form is taken as you write it. Opening the band also sets the gain to what the band asks for, higher or lower than it was, within what the radio offers. You can change it. When you tune to a band that asks for none, what stood before comes back, also after the page is loaded again, except for a slider you moved. The band itself switches no amplifier and no antenna supply: those switches are yours.

The Map tab places the same aircraft on a real map, which you can enlarge; a click on one opens all it said and lights the way it came. An aircraft that says nothing for a minute leaves the list and the map. Where there is none, the tabs say why, with a button where a tune puts it right. The map library is loaded when the tab opens, and the map itself comes from tiles.openfreemap.org.

## What it does not do

Two devices that send at the same moment less than 75 kHz apart are lost to each other. Above 10 million samples a second devices are not read, and below 2 million no aircraft are. A device's own number, an aircraft's address included, is never shown or given out. The sky and the map are centred on the aircraft and do not know where the radio stands. Without a way to the internet, or in a page a radio serves alone, the Map tab says that it could not load, and the Sky tab shows the same aircraft. It never sends, and it reads no rolling code and no tyre sensor.

## Evidence

- test: every field is read back at both its ends
- test: noise is no device
- test: the 433 MHz view names the devices it knows
- test: every protocol's figure sends a frame and reads it back
- test: the Devices tab lists what the simulated devices said, and never their own number
- test: the ADS-B view lists the simulated aircraft and draws them on the sky
- test: the ADS-B band shows a Map tab
- test: test/map.test.mjs
- test: test/carrier.test.mjs
- test: test/devices-panel.test.mjs
- test: test/aircraft.test.mjs
- test: test/band-gain.test.mjs
- test: test/aircraft-recording.test.mjs
- test: a_device_silent_for_longer_than_its_record_allows_leaves_the_list_and_another_stays
- test: on a dongle at 390 px ADS-B lists the aircraft
- test: tuned away from there, the panel, the agent, the HTTP API and MCP say where to tune
- test: every_aircraft_sent_is_listed_at_every_rate_a_radio_offers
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
