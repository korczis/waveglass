---
title: A radio with a job: at work with no page open
description: How to give a radio something to do of its own, what its states mean, who comes first when somebody else wants the radio, and what a job never does.
---

## Two radios, two things at once

Without a job a radio works only while somebody looks at it: {{idle_release_s}} s after the last reader has
left, the server lets the device go. A radio with a job is read by the server itself, so it goes on with no
page open. One can stand on [433 MHz](band:433-mhz-ism) while you listen to
[FM broadcast](band:fm-broadcast) on the other.

There is one kind of job so far, `watch`: the radio stands on a band. The server keeps one small result of it:
when it last received, the noise floor, the strongest signal, and the last frame as a coarse row of at most
{{job_row}} levels.

## Give a radio its job

A job is a few lines of data in the radio's record: its kind and its tuning. The one below is
[a file of the repository](file:examples/jobs/watch-433-mhz.json):

```sh
export WAVEGLASS_ADMIN_KEY=...          # the key the server manages its radios with
waveglass radio job garden examples/jobs/watch-433-mhz.json
waveglass radio job garden watch freq=433920000 rate=2000000   # the same, in words
waveglass radio job garden              # what it is for, and how that fares
waveglass radio job garden stop         # and start, remove
```

`garden` is the id of a radio [the server has](feature:many-radios). Over HTTP a job is set by
[changing the radio](operation:patch-api-radios-id), with the same key. Everybody who sees the radio
sees its job, in [the list of radios](operation:get-api-bridges) and in
[the radio's status](operation:get-api-status); an agent asks the tool [`bridges`](tool:bridges). The page does
not show jobs yet.

<!-- spec:job -->

## What its state says

- **off**: you stopped it, or its radio is switched off. It does not hold the device.
- **starting**: it waits for the radio's process, for the first frame of its band, or for whoever uses the
  radio to leave.
- **running**: frames of its band arrive.
- **elsewhere**: somebody tuned the radio to another band.
- **failed**: the radio gives nothing or does not take the tuning, and the job says why, in a sentence and in a short code that a program can rely on. It goes on
  by itself when a radio that went silent is back; a tuning that was refused waits until you start it again.

After a restart of the server, or of the radio's process, the job begins again, unless you stopped it.

<!-- spec:figure -->

## Who comes first

A job that is saved takes the radio from nobody: it starts when nobody has read it for {{job_left_s}} s.
**start** does not wait, and tunes the radio at once.

Whoever may tune still may. The radio moves, the job says **elsewhere** and lets the device go, and it never
tunes back by itself: start it again, or restart the radio. A pause that says who took the radio over, and gives
it back, is not there yet.

## What a job never does

It never puts a voltage on an antenna, and it never transmits: a tuning that names either is refused when it is
saved, and once more before it runs. That no antenna gets a voltage, and that a stopped job never holds a radio,
is [proven in Lean](file:proofs/Waveglass/Jobs.lean), and the server's tests replay the proof's own cases.

A job of today decodes nothing, records nothing and keeps no history: its result is the last frame's, and a
restart of the server forgets it. A sensor's readings are decoded in an open page, by the
[protocol records](feature:device-protocols).
