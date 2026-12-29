---
schema: knowledge/v1
id: listening-on-a-real-rtl-sdr
kind: knowledge
class: lesson
title: "Listening on a real RTL-SDR: carriers that are no station, readings that need a listener, and silence that proves nothing"
description: "Before saying that a band works on a real radio, or writing a check that listens to one."
status: verified
epistemics: observed
date: 2026-12-29
tags:
  - rtl-sdr
  - receiver
  - testing
about: "test/real-radio.mjs"
route: project
provenance:
  origin: authored
---

# Listening on a real RTL-SDR: what the code does not say

Measured on 2026-12-29 on one RTL-SDR with its aerial, over the program's HTTP API, at tuner gain 30, with the
program that ran before the receivers of this tree. It says nothing about those.

- **Strong and steady is not a station.** Lines stood at 120.0, 132.0, 144.0, 156.0, 160.0 and 432.0 MHz, one of
  them 55 dB over the noise. 144.0 and 432.0 are multiples of the tuner's 28.8 MHz clock; the others are not explained.
  In AM such a line gives a quiet, even sound, in FM a silent one: a level alone would have called it heard.
- **A burst is not a voice.** Short signals came up on the air band and at 70 cm and the receiver gave noise, or an
  even buzz as wide as the channel. A voice moves: judge its swing in level and its spectrum together.
- **Seconds prove no band empty.** Six rounds of two seconds a place found no speech that evening. Say
  "nothing on the air" with the time spent, never "works" and never "broken".
- **RDS, the pilot and the sound's S/N need a listener.** The program works them out only while somebody reads the
  sound, so a check that reads the spectrum alone sees no station's name.
- **Mono can be the station's own.** One strong station had no pilot while every RDS block was good.
- **One radio has one tuning.** Every open page follows it, so two tabs cannot play two bands, and a page left open
  counts as a viewer. Read the tuning before each change and stop when it is not the one set last.
- **Keep the wanted place 300 kHz or more off the centre**, and tune twice with another centre before believing a
  line: one that moves or goes with the centre is made in the receiver.
