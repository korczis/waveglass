---
schema: adr/v1
id: adr-0016
kind: adr
title: The radio is bidirectional; a transmission is agreed to one at a time, bounded and always ended
status: accepted
date: 2026-12-26
tags:
  - transmit
  - flipper
  - hardware
  - security
provenance:
  origin: authored
---

# ADR 0016: the radio is bidirectional

- Inputs: the requirements of 2026-12-26: a Flipper Zero is to be used from the page, and the
  radio is to work in both directions, not to receive only.
- The owner decided the same day: it is part of waveglass, over WebUSB and Web Serial, and it may do all the device can,
  transmitting included.
- Amends: ADR 0001 (receive only), ADR 0003 (receive only over WebUSB), ADR 0009 (the encoder reaches no
  radio).

## Context

Since v1 no code path transmitted. That kept every tool harmless: tuning a shared receiver can be
undone. A Flipper Zero is a transceiver, and so is a HackRF. Both directions are wanted.

A Flipper answers over its USB serial port with its own protocol (flipperzero-protobuf): the screen as a
stream, the buttons, the card, and its apps, which take a file and a key press from a computer. So one
with a broken display is a whole device again.

## Decision

- **Both directions are in scope for every radio.** No design, contract or driver may assume that a radio
  only receives. Where one does not transmit yet, its page and record say "not yet".
- **A Flipper Zero is a device of the page over Web Serial** (`src/flipper/`): the protocol (`wire.js`),
  the session (`link.js`), what may go on the air (`air.js`), the pane (`view.js`). It is opened by a click.
- **Every transmission is agreed to, one at a time.** The page first says the frequency, the modulation
  and the protocol. The word given is for that file and for one send.
- **Bounded and always ended.** The key is held from 0.1 to 10 s, and let go whatever fails in between.
  The firmware ends a transmission itself when the session is lost.
- **The device's own limits stand.** A frequency the firmware refuses stays refused; the page does not
  change its region or its settings.
- **No rolling codes from here.** This line of ADR 0009 stays: a protocol the firmware marks dynamic is
  shown and not sent. A copy opens nothing, and it can put the remote of the reader out of step.
- **No agent transmits by itself.** A tool for agents that transmits needs the same word of a person in
  the page. A shared radio transmits for its owner only, never for a visitor.
- **One exception: the owner's own device, shared by the owner** (ADR 0019, as of 2026-12-29). Who has
  the link presses the buttons of a device the owner put into it, and its own menus can transmit. The page says that where
  the link is made, shows who pressed what, and stops it by one control; **Confirm each press** makes the owner press each
  one instead. It holds for buttons alone: the page's own sending of a file asks for its word as before, and no agent
  presses anything.

## Consequences

- A Flipper sends the recordings of its card today. A HackRF over WebUSB and the server's radios do not
  transmit yet: each needs its own change, with these rules.
- The encoder of ADR 0009 may feed a transmitter once that change exists.
- The device's own menus can transmit, and the page gives its buttons. The pane says so.
- The page cannot know what the law allows where the reader stands. It says that the choice is theirs.
- Web Serial is in Chrome and Edge on a computer; another browser is told so.

## Since

- Since 2026-12-29 a guest's button on a shared device goes to the device at once, unless the one who shares it chose to
  confirm each press (ADR 0019). It is the one exception above, for buttons alone.
