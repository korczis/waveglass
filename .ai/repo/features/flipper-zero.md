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
docs: [README.md, .ai/repo/adrs/0016-the-radio-is-bidirectional.md, .ai/repo/adrs/0019-a-device-in-a-page-is-shared-through-a-room.md]
tags: [usb, transmit, ui]
---

## What it does

It opens a Flipper by a click, mirrors its screen as it changes, and takes short and long presses from the page's buttons or from the keyboard. A recording names its frequency, modulation and protocol before anything is sent. One agreement is good for one send, and the key is always let go. Listening uses the receiver of the device's own command line, so the screen rests meanwhile and nothing can be sent. A friend can see its screen by a link and press its buttons; you see who pressed what and can stop it, or choose to confirm each press.

## What it does not do

It sends no rolling code, writes nothing to the card and changes no setting of the device. Infrared, NFC and RFID are reached through the Flipper's own menus only. No agent can transmit through it. It works in Chrome and Edge on a computer.

## Connection

- role: companion
- transport: Web Serial
- permission: user gesture
- local_status: WebMCP status.page.devices
- control: in the page only

## Evidence

- test: the API, WebMCP and the Rhai example open the right controls without USB access
- test: test/bands.test.mjs
- test: the Czech list of types reaches Web Serial before a server answers
- test: a Flipper recovers while the same radio keeps playing
- test: the list of devices connects a Flipper, and says what to do each time it cannot
- test: a Flipper comes back when it is plugged in again
- test: the Flipper listens on 433.92 MHz
- test: a Flipper on USB: its screen, its buttons and its card
- test: a recording is sent only after a yes, once, and Stop ends it
- test: test/flipper.test.mjs
- example: examples/flipper.mjs
- example: examples/bands/433-mhz-ism.rhai
- doc: ### A Flipper Zero on this computer (Web Serial)
- explained: Remotes, doorbells and sensors the device can decode
- ui: btn-unit-listen
- api: /api/entities
- mcp: entity
- mcp: status
- opens: ?pane=radios&type=flipper
- module: src/flipper/air.js
- module: src/flipper/link.js
- module: src/flipper/view.js
- module: src/flipper/wire.js
