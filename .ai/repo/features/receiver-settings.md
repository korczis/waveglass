---
schema: feature/v1
id: receiver-settings
kind: feature
title: Set every parameter of the receiver, keep it as a preset, and follow a station off the dial
short_title: Receiver settings
headline: Set the receiver for the station you hear, and have it set the same next time.
summary: A button beside the receiver opens its parameters; a preset keeps the station with them. Narrowband FM and AM have a squelch that listens for a carrier, and an AFC that follows a carrier the radio's crystal puts beside the dial.
status: stable
weight: 21
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, profiles/README.md, .ai/repo/adrs/0031-a-receiver-follows-its-carrier.md]
tags: [receiver, dsp, ui]
---

## What it does

It draws a control for each parameter the receiver's profile declares, keeps a station with their values in this browser, and brings them back on a recall. The status line says how far the carrier lies from the dial, whether the squelch is shut, and the CTCSS tone.

## What it does not do

It does not find the right settings by itself. A carrier more than about 6 kHz off the dial is not followed, and a radio whose program is older has fewer settings.

## Evidence

- test: the settings open beside the receiver, are kept as a preset and come back with it
- test: kept with its settings, a station stands there once and no other is touched: the proven cases
- doc: **Sets the receiver, and keeps it so.**
- explained: What this receiver can be set to
- ui: btn-settings
- api: /api/params
- mcp: listen
- opens: ?f=446.000&m=nfm&listen=446.00625
