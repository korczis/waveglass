---
schema: feature/v1
id: crystal-correction
kind: feature
title: One correction for the crystal of each radio, kept with the device
short_title: Corrects a radio's crystal
headline: A cheap receiver stands beside every station by the same share; one number puts it right for good.
summary: A signed number in parts per million for each radio, zero until you set it, applied once where the hardware is tuned and kept by the device's serial number; every frequency you read, link to or record is the true one.
status: stable
weight: 36
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [quality, tuning]
---

## What it does

You say by how many parts per million the radio shows a known carrier too high, and from then on it is asked for that much more wherever it is tuned. The number belongs to the device: another station, a preset or a link never changes it, and it is there again after a restart. It works for a radio at a server and for a HackRF on this computer's USB.

## What it does not do

It measures nothing by itself and proposes no number. It leaves the clock of the converter as it is. A driver's own correction is never set, so nothing is corrected twice.

## Evidence

- test: the_correction_is_the_devices_and_only_what_the_device_is_asked_for_has_it
- test: a_correction_goes_with_the_serial_number_to_any_radio
- test: the correction of a crystal moves what is seen and never what is said, and stays with its radio
- test: the HackRF on USB is corrected where it is tuned and nowhere else, and this browser keeps it by its serial number
- test: test/crystal.test.mjs
- example: examples/crystal.mjs
- doc: **Corrects a radio's crystal.**
- explained: Above zero when this radio shows a known carrier too high
- ui: in-ppm
- api: /api/tune
- mcp: tune
- opens: #run
- module: native/radio/crystal.rs
- module: src/crystal.js
