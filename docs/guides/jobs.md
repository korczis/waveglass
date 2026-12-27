---
title: A radio with a job: at work with no page open
description: How to give a radio something to do of its own, what its states mean, who comes first when somebody else wants the radio, and what a job never does.
---

## Two radios, two things at once

Without a job a radio works only while somebody looks at it: {{idle_release_s}} s after the last reader has
left, the server lets the device go. A radio with a job is read by the server itself, so it goes on with no
page open. One can stand on [433 MHz](band:433-mhz-ism) while you listen to
[FM broadcast](band:fm-broadcast) on the other.

There are two kinds of job:

- **watch**: the radio stands on a band. The server keeps one small result of it: when it last received, the noise
  floor, the strongest signal, and the last frame as a coarse row of at most {{job_row}} levels.
- **decode**: the radio stands on a band and the server keeps what the devices there said, by the
  [protocol records](feature:device-protocols): the temperature of a thermometer, the door contact that opened.

## Give a radio its job

A job is a few lines of data in the radio's record: its kind, its tuning and what its kind takes beside them. The
one below is [a file of the repository](file:examples/jobs/decode-433-mhz.json), and there is
[one that only watches](file:examples/jobs/watch-433-mhz.json):

```sh
export WAVEGLASS_ADMIN_KEY=...          # the key the server manages its radios with
waveglass radio job garden examples/jobs/decode-433-mhz.json
waveglass radio job garden decode freq=434000000 rate=2000000 protocols=nexus-th,ev1527   # or in words
waveglass radio job garden              # what it is for, and how that fares
waveglass radio readings garden         # what it received, the newest last
waveglass radio job garden stop         # and start, remove
```

`garden` is the id of a radio [the server has](feature:many-radios). Over HTTP a job is set by
[changing the radio](operation:patch-api-radios-id), with the same key. Everybody who sees the radio
sees its job, in [the list of radios](operation:get-api-bridges) and in
[the radio's status](operation:get-api-status); an agent asks the tool [`bridges`](tool:bridges). The page asks
before it takes a radio from its job, and says who has it; what the job found it does not show yet.

<!-- spec:job -->

## What a decode job keeps

It decodes at 433 MHz on one radio while somebody listens to another one, and it keeps the newest {{job_readings}}
readings, none older than {{job_age_h}} hours. `keep` in the job changes both, up to {{job_readings_max}} readings and
{{job_age_max_d}} days; the oldest go first. `protocols` names those you want; without it every device that sends in
the band is kept. A protocol the server does not know, or one that sends elsewhere, is refused when the job is saved,
and so is a band no known protocol sends in.

Tune **beside** the frequency of the devices, as the example does with 434 MHz for those near 433.92: at the very
middle of a band stands the radio's own spike, and a device that sends there is not heard.

The list of radios carries a short form: how many devices, how many readings, and the newest one. All of them are one
[request](operation:get-api-readings) away, and an agent asks the tool [`readings`](tool:readings).

**A restart of the server forgets the readings**: they are kept in memory only. So does another job, and a changed
`keep` or `protocols` makes it another one. A job that is stopped, or whose radio was tuned elsewhere, keeps what it
has until it is too old.

A device has only the number this job gave it, in the order they were heard. What it sends of itself on the air is
never given out, here as in the page, so after its radio started again the same thermometer is a new device. Car
keys, rolling codes and tyre sensors are not among the protocols.

## What its state says

- **off**: you stopped it, or its radio is switched off. It does not hold the device.
- **starting**: it waits for the radio's process, for the first frame of its band, or for whoever uses the
  radio to leave.
- **running**: frames of its band arrive.
- **paused**: somebody took the radio over. The job says who, and until when at most.
- **elsewhere**: the radio is on another band and nobody took it over, which happens when its process is tuned past
  the server. The job returns when you start it.
- **failed**: the radio gives nothing or does not take the tuning, and the job says why, in a sentence and in a short code that a program can rely on. It goes on
  by itself when a radio that went silent is back; a tuning that was refused waits until you start it again.

After a restart of the server, or of the radio's process, the job begins again, unless you stopped it.

<!-- spec:figure -->

## Who comes first

A job that is saved takes the radio from nobody: it starts when nobody has read it for {{job_left_s}} s.
**start** does not wait, and tunes the radio at once.

A radio at work stays on its band. Whoever may tune can listen to any channel **inside** that band and set the gain,
and the job goes on. A tuning that would leave the band is refused with the job's name, and the page asks whether to
**take over**. Then the job is paused and everybody sees by whom.

The radio goes back to its job when you press **Give back**, when nobody has read or tuned it for {{job_gone_s}} s, or
{{job_hold_min}} minutes after the last tuning, even if you still listen: a tab left open must not end a job for good. The
page counts the minutes, marks the last five, and **Keep it** begins them again.

The job then begins from what the radio itself starts with, and not from what was tuned meanwhile: the band, the gain and
the switches of whoever had it are gone, and a switch that puts a voltage on the antenna is off.

Over HTTP a [tuning](operation:post-api-tune) carries `"take": true`, and `{"give": true}` gives the radio back. An
agent has `take_over` and `give_back` in the tool [`tune`](tool:tune).

## When the server is replaced

A job this server does not know, from a newer one or with a protocol that has another name now, stays in the file as it
is. Its radio runs without it and says so; the other radios notice nothing. A server from before there were jobs is
stricter: it refuses the whole file. Before you go back to one, remove the jobs with `waveglass radio job garden
remove`, or restore the file `radios.json.before` if it has none.

## What a job never does

It never puts a voltage on an antenna, and it never transmits: a tuning that names either is refused when it is
saved, and once more before it runs. That no antenna gets a voltage, and that a stopped job never holds a radio,
is [proven in Lean](file:proofs/Waveglass/Jobs.lean), and so is
[the bound of what it keeps](file:proofs/Waveglass/Readings.lean); the server's tests replay the proofs' own cases.

A job of today records no samples and no sound, and what it keeps does not survive a restart of the server.
