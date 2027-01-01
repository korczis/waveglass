---
schema: feature/v1
id: iq-recording
kind: feature
title: The last seconds of a signal as samples, though they are already over
short_title: Samples to keep
headline: A short transmission is gone before you react; ask the radio for the seconds just past.
summary: A radio keeps the newest seconds of the channel it listens to and gives them as one SigMF archive, which other programs open and in which the devices are found again.
status: stable
weight: 71
rules: [project.new-code-tested, project.proven-and-measured, fleet.capability-exists-on-every-surface]
docs: [README.md, docs/waveglass.sigmf-ext.md, .ai/repo/adrs/0022-a-recorded-experiment-comes-first.md]
tags: [record, receiver, rust]
---

## What it does

`GET /api/recording` answers with the samples a radio kept of its channel, the same as `/api/iq` sends: the newest 30 seconds, or as many as `WAVEGLASS_KEEP_S` says, up to ten minutes. `?seconds=` asks for less. The archive says when it began, on what frequency, and how many samples are missing where some were lost; a retune begins a new part of it. A saved archive gives the messages of the devices that were on the air.

## What it does not do

It keeps samples only while somebody watches or hears the radio, and only of the channel at the dial, not of the whole span. The page has no button for it yet. The public page and a radio on USB keep nothing.

## Evidence

- test: it_keeps_the_newest_within_its_room
- test: a_gap_and_a_retune_stay_in_the_cut_and_what_was_before_it_does_not
- test: every_gap_is_a_capture_and_says_what_is_missing
- test: another_program_reads_the_archive
- test: a_saved_cut_gives_the_messages_that_were_on_the_air
- test: test/blocks.test.mjs
- doc: GET /api/recording
- api: /api/recording
- opens: #run
- module: native/core/ring.rs
- module: native/sigmf/lib.rs

## Existence

- ui: not applicable, the page has no control for it yet; a program asks the address
- explained: not applicable, nothing in the page shows it yet; the operation's own page and the SigMF extension document explain it
- deployed: not applicable, a radio's server keeps the samples and the public Pages serves no server; CI runs the route's tests before every deploy
- api_mcp: not applicable, the HTTP route has it (/api/recording); an MCP tool answers a model, and a model reads no samples
