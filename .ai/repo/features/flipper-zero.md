---
schema: feature/v1
id: flipper-zero
kind: feature
title: A Flipper Zero on this computer, its screen, buttons and card in the page
short_title: Flipper Zero
headline: Use a Flipper Zero from the page, even one with a broken display, and send its own recordings.
summary: src/flipper/ speaks the Flipper's own protocol over Web Serial. The page shows its live screen, lists what its receiver decodes (433.92 MHz at first), presses its buttons, reads the Sub-GHz recordings on its card and, after you agree to each one, transmits them for at most ten seconds.
status: stable
weight: 101
rules: [project.new-code-tested, project.proven-and-measured, fleet.capability-exists-on-every-surface]
docs: [README.md, .ai/repo/adrs/0016-the-radio-is-bidirectional.md]
tags: [usb, transmit, ui]
---

## What it does

It opens a Flipper by a click, mirrors its screen as it changes, and takes short and long presses from the page's buttons or from the keyboard. A recording names its frequency, modulation and protocol before anything is sent. One agreement is good for one send, and the key is always let go. Listening uses the receiver of the device's own command line, so the screen rests meanwhile and nothing can be sent.

It can be shared: a link shows its live screen to a friend, who presses its buttons only after the owner says yes, for ten minutes at most, and the owner stops it with one click.

## What it does not do

It sends no rolling code, writes nothing to the card and changes no setting of the device. Infrared, NFC and RFID are reached through the Flipper's own menus only. No agent can transmit through it. It works in Chrome and Edge on a computer.

## Evidence

- test: the list of devices connects a Flipper, and says what to do each time it cannot
- test: a Flipper comes back when it is plugged in again
- test: the Flipper listens on 433.92 MHz
- test: a Flipper on USB: its screen, its buttons and its card
- test: a recording is sent only after a yes, once, and Stop ends it
- test: test/flipper.test.mjs
- test: allowed, the friend's finger moves the device, and both see it
- test: test/room.test.mjs
- doc: ### A Flipper Zero on this computer (Web Serial)
- explained: Remotes, doorbells and sensors the device can decode
- ui: btn-unit-listen
- opens: ?f=433.920&m=nfm

## Existence

- api_mcp: not applicable, the Flipper hangs on the visitor's own computer and only the page reaches it; there is no server for an HTTP route, and no agent may transmit without a person's word in the page (ADR 0016)
