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
docs: [README.md, protocols/README.md, .ai/repo/adrs/0030-protocols-are-read-while-it-runs.md]
tags: [decoders, rhai]
---

## What it does

It describes devices that send short bursts at 433.92 MHz: thermometers, hygrometers, weather masts, rain gauges, a soil probe, the contacts of a house alarm, and the chips of doorbells and remotes. On a protocol's page you set the values, slow the clock or damage some rows, and the decoder that runs in your browser says what it still reads, or that too few rows agree. The page also says whether the record ever met a real device: how it read the recordings other people made of one, or that none was at hand.

In the 433 MHz view the Devices tab lists those the radio hears, each with what it last said, its level and its age. algoglyph's burst receiver finds them anywhere in the span; the same Rust runs in the server and in the page.

A weak remote or alarm contact is read although noise breaks its signal: a pulse or a gap too short for its protocol is joined again to the times around it. Noise as long as a real pulse cannot be told from one and costs the row it fell into.

Two kinds of device can send the same frame. A check of eight bits or more decides when it holds for one of them alone; where nothing decides, the tab names both and shows no value.

A burst no protocol reads is listed under the devices: its frequency, level, pulse and gap lengths, how a bit is likely told, and which protocols it looks like. That is a guess from its shape and never a device.

Each device has a panel made for it: a gauge, a trend, a lamp, a compass or a plain value, as a short script beside its protocol says. A protocol of your own is a folder on the server with those two scripts. The server reads it when the radio starts, without a build, and `waveglass protocol check` says what is wrong with it.

When the computer or the radio loses samples, the list says how many times. A transmission is never put together over a gap: the part before it and the part after it are read each for itself (`native/core/block.rs`). The two halves of an aircraft's position are messages of their own, so they are joined over a gap when they came at most ten seconds apart. While the computer is busy elsewhere, up to a second of samples waits for the receiver: 64 MB at 8 million samples a second, for each radio.

In the ADS-B view it reads the aircraft in sight of the aerial, with algoglyph's Mode S receiver: flight, height, speed, course, climb and place, put together from their messages. The Sky tab draws them around their own middle, each with the way it came.

The receiver of aircraft needs 1 MHz of the span on each side of 1090 MHz. The band therefore opens at the centre the radio's sample rate allows, and where you tune away from it, the Devices tab, the HTTP API and the MCP tool say between which frequencies the centre may stand. A frequency typed in the tuning field, a memory and a link end where aircraft are read too; the centre field of the radio form is taken as you write it. Opening the band also sets the gain to what the band asks for, higher or lower than it was, within what the radio offers. You can change it. When you tune to a band that asks for none, what stood before comes back, also after the page is loaded again, except for a slider you moved. The band itself switches no amplifier and no antenna supply: those switches are yours.

The Map tab places the same aircraft on a real map, which you can enlarge; a click on one opens all it said and lights the way it came. An aircraft that says nothing for a minute leaves the list and the map. Where there is none, the tabs say why, with a button where a tune puts it right. The map library is loaded when the tab opens, and the map itself comes from tiles.openfreemap.org.

A recording from a file goes the same way: a Flipper Zero's raw `.sub`, or the samples of HackRF, rtl_433 or URH. Open it in the Devices tab, where it stays in the page, or run `waveglass read`. It may be of any length: it is read piece by piece, the tab shows how much is read and can stop, the reading goes on when you tune to another band, and the answer counts what it has no room for. What a file only claims is shown as a claim.

## What it does not do

Two devices that send at the same moment less than 75 kHz apart are lost to each other. Above 10 million samples a second devices are not read, and below 2 million no aircraft are. A device's own number, an aircraft's address included, is never shown or given out. It reads no device that keys its frequency instead of its carrier. The sky and the map are centred on the aircraft and do not know where the radio stands. Without a way to the internet, or in a page a radio serves alone, the Map tab says that it could not load, and the Sky tab shows the same aircraft. A protocol of your own is read by a radio of the server; one that the browser drives reads the shipped ones. A SigMF recording is not read from a file: give its samples alone, with their format, rate and centre. It never sends, and it reads no rolling code and no tyre sensor.

## Evidence

- test: every field is read back at both its ends
- test: a protocol says on its page whether it was ever tried on a real device
- test: a_burst_nobody_read_is_never_kept_as_a_device_whatever_it_looks_like
- test: noise is no device
- test: a_weak_press_is_read_though_noise_breaks_it
- test: a Nexus-TH and a Rubicson share a frame
- test: recordings are read from their samples, counted by protocol, and a false reading is counted too
- test: the 433 MHz view names the devices it knows
- test: every protocol's figure sends a frame and reads it back
- test: the Devices tab lists what the simulated devices said, and never their own number
- test: the ADS-B view lists the simulated aircraft and draws them on the sky
- test: a recording from a file is read in this page, from pulses and from samples
- test: pieces_of_any_size_give_the_answer_of_the_whole
- test: a_long_recording_takes_no_more_memory_than_a_short_one
- test: a_long_file_and_a_long_pipe_are_never_held_whole
- test: test/blocks.test.mjs
- test: test/devices-panel.test.mjs
- test: a_file_written_over_between_the_two_passes_is_refused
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
- test: test/device-panel.test.mjs
- test: a_folder_is_a_protocol_and_its_recording_is_read_by_it
- test: what_does_not_hold_is_left_out_with_its_reason_and_the_others_are_read
- test: a device of a protocol the page was not built with is drawn by the panel its server gives
- test: a_burst_nobody_reads_is_shown_by_its_shape_and_a_guess
- test: test/confusion.test.mjs
- example: examples/aircraft.mjs
- example: examples/protocols/weather/cellar-meter
- doc: **Device protocols as records.**
- explained: Those heard stand in the Devices tab
- ui: band-devices
- api: /api/protocols
- mcp: devices
- opens: ?f=433.920&sr=2&m=nfm
- module: native/rhai/protocol/coding/pairs.rs
- module: native/rhai/protocol/burst.rs
- module: native/server/protocols.rs
