---
schema: knowledge/v1
id: borrowing-a-radio
kind: knowledge
class: lesson
title: "Borrowing somebody's radio over the HTTP API: whose tuning is in force, what comes back, what stays in memory, and when a band may be called empty"
description: "Before writing a script or a test that tunes a running radio and gives it back, or changing test/real-radio.mjs."
status: verified
epistemics: observed
date: 2026-12-29
tags:
  - radio
  - http-api
  - testing
about: "test/real-radio.mjs"
route: project
provenance:
  origin: authored
---

# Borrowing somebody's radio: what the API does not say

## Giving it back

- **A tuning's number is not enough to know it by.** `configuration` starts at 0 with every start of
  the program, so after a restart somebody else's tuning can carry the number of one's own. Compare
  `/api/params` too.
- **A tuning without an answer may still land**, also after the next one was sent. Keep every one that
  was not answered, or the late one looks like somebody else's and the radio is left where it is.
- **Read `wishes` as well as the parameters** (`GET /api/plan`). A choice or a switch such as `ctcss`,
  `stereo` or `deemph` goes along from one receiver to the next, and `/api/params` shows only those of
  the receiver in force. A value of a range, such as `squelch`, is dropped by the change of receiver
  itself, so there is nothing to put back. Only a receiver that has a choice takes it: tune to that
  one, then back.
- **What is not told is unknown.** A program that lists no switch has not said that the antenna has no
  voltage. Stop there.
- **A stream that ended is counted for up to about 10 s** where the program has nothing to write to it,
  and for a tenth of a second where a channel is tuned. Without that allowance a tool takes itself for a
  guest; with too much of it a guest passes for the tool. Tune to a channel first, then allow for little.
- **The program keeps the last seconds of the channel** (`/api/recording`), counted by what was
  received and not by the clock. What was listened to leaves it only when something else is.
- **The ending is the part to test.** A signal that ends the steps must not end the putting back, and
  the first one may come during the ending. Send each signal at each stage, and kill the tool too.
- **The record of the owner's tuning outlives the run** until the tuning is back whole, and the next
  run has to find it wherever that one writes. Otherwise it takes the leftover for the owner's.
- **Print only words of the tool's own.** A program's error can hold a station's name, a serial number
  or an address, and so can the message of a JSON parser.

## Saying what is on the air

- **A frame has `channel` only while somebody listens to the channel.**
- **A bare FM carrier is not silent.** Its hiss rises by 6 dB an octave, so it is unlike the hiss of an
  empty channel and passes for a sound. Digital speech in an FM receiver is just like hiss.
- **A call lasts seconds.** Looking over a whole band first and listening afterwards misses it: listen
  after each piece of the band, and go round until the time is over. How long one channel holds the
  radio is measured, not felt: of 192 runs with a call of 4 s every 40 s, listening 2.5 s at a time told a voice
  in 166 (of 96, 6 s in 74 and 1.5 s in none, since a voice is told from 2 s on).
- **Whoever stands in for a part hides its faults.** The made air had its own way to read samples, so nobody
  saw that the suite's counted 2 bytes where 4 are sent, and listened half as long as it said. Put the
  stand-in at the edge (the network), and hold what is said against a clock.
- **"Nothing on the air" needs its time and its count.** Say how long was listened, and how many
  signals stood there that were not understood.
- **A strong steady carrier hides weak signals in every window that holds it.** Set the edge of the
  windows beside it, so that only a narrow one has it, and the centre too while a channel is listened to:
  searching without the carrier and listening with it lost 17 of 24. Within 0.39 MHz of it nothing helps.
- **A band drowned in noise reads like an empty one**, because levels are taken over its own floor. Hold
  the floor against a quiet place at the same gain: 10 dB more is said, 15 dB more lost every call of
  25 dB on the made air.
- **A carrier that ends sounds like something**: the squelch lets hiss through as it shuts. Leave that
  out before a sound is judged.
- **Some frequencies are asked for to the hertz.** At 2 MS/s aircraft leave no room beside their own centre,
  and a centre moved by the radio's clock (9.4 ppm is 10 kHz there) is refused. Take the centre from
  `devices_need`, and call the program wrong only when it refuses what it asked for itself.
- **Aviation's beacons may not be received at all.** Another steady carrier can then prove AFC and the
  sidebands, and cannot blame them: nobody knows that it is clean.
- **A test that a mend is needed is run once without the mend.** Three of this suite's tests passed without it,
  because the made radio ended by itself before the mend could matter.
- **Stations may send neither stereo nor RDS.** Read the pilot (19 kHz) and the data (57 kHz) from the
  samples; the receiver is wrong only when it misses what is there.
