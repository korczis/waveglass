---
schema: feature/v1
id: receiver-settings
kind: feature
title: Set the parameters of the receiver and keep them with the station
short_title: Receiver settings
headline: Set the receiver for the station you hear, and have it set the same next time.
summary: A button beside the receiver opens the parameters its profile declares; a preset keeps the station with all of them, and a recall sets them again.
status: stable
weight: 21
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, profiles/README.md, .ai/repo/adrs/0031-a-receiver-follows-its-carrier.md]
tags: [receiver, dsp, ui]
---

## What it does

It draws a control for each parameter the receiver's profile declares, keeps a station with their values in this browser, and brings them back on a recall. A receiver picked by hand comes back as it was set; a station kept under Auto brings the receiver of its frequency, with the settings that were moved off its own. The width and the squelch have sliders of their own and are kept too.

## What it does not do

It does not find the right settings by itself, and it keeps them in this browser only. A radio whose program is older has fewer settings; those it lacks are left out of a recall, and a value it does not take gives way to the receiver's own. It does not turn on a switch that puts a voltage on the antenna: it says that the switch was on.

## Evidence

- test: the settings open beside the receiver, are kept as a preset and come back with it
- test: a station keeps the settings of its receiver, and a recall sets them again
- test: test/memories.test.mjs
- doc: **Sets the receiver, and keeps it so.**
- explained: Settings: what this receiver can be set to
- ui: btn-settings
- api: /api/params
- mcp: listen
- opens: ?f=446.000&m=nfm&listen=446.00625
