---
schema: feature/v1
id: constellation
kind: feature
title: See a digital signal as its points, with its lock, error, symbol rate and carrier offset
short_title: Constellation
headline: Tune a digital signal and see whether the receiver holds it.
summary: Fifteen modulations of symbols from algoglyph's list (PSK, QAM, APSK) are receivers with their own settings. Their output is points and no sound, drawn over the places the modulation uses and said in words.
status: stable
weight: 22
rules: [project.new-code-tested, fleet.capability-exists-on-every-surface]
docs: [README.md, profiles/README.md]
tags: [receiver, dsp, ui]
---

## What it does

It follows the carrier and the symbols of the signal at the dial and draws its newest points, at most 256 in a frame, whether the server or this page receives. The words beside the drawing say whether it is locked, how far the points lie from their places, the symbol rate and the carrier's offset. Unlocked, they say what to try.

## What it does not do

It gives no sound and reads no message. It does not find the modulation or the symbol rate by itself: set the rate as exactly as you know it. A QPSK signal at 4,800 symbols a second that was 0.15 per cent off was found within four seconds, one farther off later, and one that is one per cent off may not be found. A table of sixteen places or more is found only close to its carrier: within about 10 Hz of the dial at 4,800 symbols a second, and within about 50 Hz with the carrier loop at 25 ‰. A bare carrier with nothing on it can read as locked: all its dots then stand in one place. The receiver can say locked at a wrong symbol rate too, so the rate has to be known.

## Evidence

- test: a digital signal is drawn as its points and gives no sound, from the server's receiver and from the browser's
- test: the public page draws a digital signal by itself, and the drawing fits a phone
- test: a digital station is drawn as its points and has no sound, and the station before it is heard again after
- test: test/dsp.test.mjs
- test: test/panels.test.mjs
- test: points_go_with_the_frames_and_make_no_sound
- example: docs/examples/profiles/tetra-carrier.rhai
- doc: **Shows a digital signal as its points.**
- explained: Each dot is one symbol
- ui: band-panels
- api: /api/stream
- mcp: receiver
- opens: ?f=1295.700&m=qpsk&listen=1296.2
- module: native/symbols.rs
- module: src/panels/constellation.js
