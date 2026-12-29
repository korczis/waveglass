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
- **A stream that ended is counted for up to about 10 s**: the program finds out when it writes, and a
  silent channel is written to every 5 s. Without that allowance a tool takes itself for a guest.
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
  after each piece of the band, and go round until the time is over. With 3 minutes, a call of 4 s
  every 40 s on the air band was caught in 82 of 96 runs on a made air through the real receiver, and
  in none of 16 before.
- **"Nothing on the air" needs its time and its count.** Say how long was listened, and how many
  signals stood there that were not understood.
- **A strong steady carrier hides weak signals in every window that holds it.** Set the edge of the
  windows beside it, so that only a narrow one has it.
- **Stations may send neither stereo nor RDS.** Read the pilot (19 kHz) and the data (57 kHz) from the
  samples; the receiver is wrong only when it misses what is there.
