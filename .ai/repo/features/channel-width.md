---
schema: feature/v1
id: channel-width
kind: feature
title: A channel filter you set, by drag, slider or key
short_title: Channel width
headline: Make the receiver's channel as wide or as narrow as the station next to yours allows.
summary: The shaded channel on the spectrum is the receiver's filter; drag an edge, move the Width slider or press - and +, and the receiver changes only its filter, keeping the pilot lock, stereo and RDS.
status: stable
weight: 40
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, docs/consensus/2026-12-14-channel-width/decision.md]
tags: [dsp, receiver, ui]
---

## What it does

Narrower rejects a close neighbour and its hiss; wider keeps a strong station's multiplex whole. The width is in the link (`bw=`), the API (`width`) and the `tune` tool (`width_khz`).

## What it does not do

It does not go below or above the range each mode takes; a link outside it opens at the nearest width.

## Evidence

- test: the channel width: the range, - and +
- test: the_width_decides_what_a_close_neighbour_leaves_in_the_channel
- doc: **A channel filter you set.**
- explained: The channel filter: narrower rejects a close neighbour
- ui: in-width
- api: /api/tune
- mcp: tune
- opens: ?f=98.000&m=wfm&listen=99.1&bw=150
- module: native/receiver.rs
