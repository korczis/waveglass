---
schema: feature/v1
id: rust-radio
kind: feature
title: The radio itself in one program, with nothing beside it to install but its driver
short_title: Radio in one program
headline: Copy one program to the machine with the radio, start it, and it receives.
summary: The process that owns a radio is part of the one Rust program. It tunes the device, makes the spectrum, demodulates, reads RDS and names the other stations, and hands each listener a queue of their own, so a slow one never holds up the rest. SoapySDR is loaded only when a real device is opened.
status: stable
weight: 137
rules: [project.new-code-tested, project.no-new-python, project.proven-and-measured, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0017-the-radio-in-rust.md]
tags: [server, receiver]
---

## What it does

waveglass serve runs each radio as waveglass worker. waveglass find lists the devices SoapySDR sees. waveglass bridge gives one radio to a web server elsewhere, or to a browser, and with --discover announces it on the network; waveglass web finds such radios, and waveglass remote brings one at home to a rendezvous. A radio gives only so many samples a second. When one gives more, its driver is handing out old ones again, heard as noise and stutter in every mode; the device is then opened anew, and the page says so.

## What it does not do

It announces nothing on the network unless it is told to. It brings no driver: SoapySDR and the device's module are installed on the machine.

## Evidence

- test: a_device_is_found_opened_set_read_and_let_go
- test: a radio plays while another is switched off, and it comes back to its reader by itself
- test: the_server_gets_every_answer_and_a_stranger_none
- test: a_queue_and_a_step_are_what_the_proofs_say
- test: a_restarted_radio_gives_no_sample_twice
- test: a_radio_that_gives_the_same_samples_again_is_opened_anew
- test: a_radio_that_keeps_time_is_never_told_and_one_that_repeats_is_within_a_second
- test: no_frame_in_time_is_said
- doc: **What a radio's process is.**
- explained: The server is one program.
- ui: btn-setup
- api: /api/spectrum
- mcp: spectrum
- opens: ?setup=1
- module: native/radio/engine.rs
- module: native/radio/tuning.rs
- module: native/radio/fan.rs

## Existence

- deployed: not applicable, a radio stands on the machine of whoever owns it and the public Pages serves no server; CI runs the page in Chrome over the program before every deploy
