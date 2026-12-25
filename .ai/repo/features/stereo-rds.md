---
schema: feature/v1
id: stereo-rds
kind: feature
title: Stereo from the 19 kHz pilot, and the station's RDS name and text
short_title: Stereo and RDS
headline: Hear a strong station in stereo and read its name and RadioText next to the frequency.
summary: A PLL locks to the pilot, L-R comes from 38 kHz and is mixed in only as far as the audio SNR leaves room, and RDS is decoded from 57 kHz with burst-error correction.
status: stable
weight: 30
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [receiver, dsp]
---

## What it does

It decodes the stereo pilot, the L-R channel and RDS groups 0A, 2A and 4A, and shows the station name, RadioText, programme type and PI.

## What it does not do

It decodes no RDS group beyond 0A, 2A and 4A, and no alternative-frequency list.

## Evidence

- test: WFM decodes the station's stereo pilot and RDS
- test: test_stereo_pilot_and_rds_from_the_simulator
- test: test_rds_is_encoded_as_the_standard_says
- doc: **Stereo and RDS.**
- explained: stereo pilot, and how much L-R the receiver lets in
- ui: in-stereo
- api: /api/tune
- mcp: receiver
- opens: ?f=98.000&m=wfm&listen=99.1
