---
schema: feature/v1
id: tuning
kind: feature
title: Tune like a radio by digits, wheel, arrows, a click on the spectrum, a typed frequency
short_title: Tunes like a radio
headline: Tune by the digit, by the step, by the signal or by a click, with the keyboard or the mouse.
summary: A large frequency display tuned digit by digit with the wheel, a step per service, arrow keys, [ and ] through the signals in view, a click anywhere on the spectrum or waterfall, / to type a frequency, G to find a band or a channel by name, number or purpose, and ? for every shortcut.
status: stable
weight: 50
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md]
tags: [ui]
---

## What it does

It tunes the shared receiver from any of those inputs and keeps the tuning in the address, so a link reopens the same station. The wheel or a drag over the spectrum moves the view along the band and the radio after it.

The field above the bands finds a band, a channel or a frequency as you type, in English or Czech. The channel's number wins in the band you are in; nothing is tuned before you choose. A ruler shows where each band lies in the spectrum.

**Find the gain** climbs through the radio's gain stages until the noise off the antenna stands over the radio's own, or a strong station comes near full scale.

## What it does not do

It does not scan or search the band on its own.

## Evidence

- test: arrow keys tune by the step
- test: the wheel over a digit tunes that digit
- test: a click on the spectrum listens there
- test: the wheel, a drag and the . key move along the band, and the radio follows
- test: ? opens the shortcuts dialog
- test: test_tune_validates_and_answers_the_tuning_in_force
- test: Find the gain climbs until the strongest signal has just room enough, and says why it stopped
- test: the gain is found where the noise off the antenna stands over the one of the converter
- test: a channel is found by its number, in the band in use first, and says when it is on air
- test: a word finds what a channel is for, a frequency is tuned in the mode of its band
- test: test/finder.test.mjs
- doc: **Tunes like a radio.**
- doc: **Finds a band or a channel by typing.**
- doc: **Finds its gain.**
- explained: scroll over a digit, or click its upper or lower half
- ui: freq-display
- api: /api/tune
- mcp: tune
- opens: ?f=98.000&m=wfm&listen=99.1
