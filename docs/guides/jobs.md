---
title: A radio with a job: at work with no page open
description: How to give a radio something to do of its own, what its states mean, who comes first when somebody else wants the radio, and what a job never does.
---

## Abstract

A radio is worth most when it listens while nobody is there. A job gives it something to do of its own: to stand in one place, to write down what the devices there say, or to go through a whole range and remember who sends in it. This guide shows how to give a radio a job, what the job keeps, and who comes first when a person wants the same radio. It also says what one can expect of it. A radio that goes about does not hear what is sent elsewhere at that moment, and a shelf with a fixed number of places fills up. Both can be computed beforehand, and two labs do it. In the first you find out how likely a scan is to be looking when somebody speaks. In the second you see how far back a shelf of readings reaches.

**The question of this guide:** what does a radio know in the evening of what was on the air during the day?

- If you want to begin at once, read "Give a radio its job".
- If a scan did not find a sender you know of, read "The chance of being there" and try the lab under it.
- If somebody took your radio away, read "Who comes first".

## Two radios, two things at once

Without a job a radio works only while somebody looks at it: {{idle_release_s}} s after the last reader has
left, the server lets the device go. A radio with a job is read by the server itself, so it goes on with no
page open. One can stand on [433 MHz](band:433-mhz-ism) while you listen to
[FM broadcast](band:fm-broadcast) on the other.

There are four kinds of job:

- **listen**: the radio stays on one station with its receiver and its settings, so whoever opens it hears that station at
  once. The server says how strong the station is and what it calls itself.
- **watch**: the radio stands on a band. The server keeps one small result of it: when it last received, the noise
  floor, the strongest signal, and the last frame as a coarse row of at most {{job_row}} levels.
- **decode**: the radio stands on a band and the server keeps what the devices there said, by the
  [protocol records](feature:device-protocols): the temperature of a thermometer, the door contact that opened.
- **scan**: the radio goes through a whole range, window by window, again and again. The server remembers which part
  it looked at, which signals stood there, how strong they were, since when, and in how many of the looks.

## Give a radio its job

In the page, open [the radios of this server](feature:many-radios) and press **Job** on a radio's card, or open the radio
and choose **Its job** beside its band. Both need the admin key. Choose what the radio does, and the form shows the fields
of that kind and of that radio, and no others: another driver or another receiver brings its own. **Save and start**
begins at once, **Stop** lets the radio go, and **Nothing of its own** takes the job away. When the server refuses a
value, it says why under that field. No switch that puts a voltage on the antenna is in the form.

A job is a few lines of data in the radio's record: its kind, its tuning and what its kind takes beside them. The
one below is [a file of the repository](file:examples/jobs/decode-433-mhz.json), and there is
[one that only watches](file:examples/jobs/watch-433-mhz.json),
[one that listens](file:examples/jobs/listen-fm.json), and
[one that scans the FM band](file:examples/jobs/scan-fm.json):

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
[the radio's status](operation:get-api-status); an agent asks the tool [`bridges`](tool:bridges), or
[`jobs`](tool:jobs) for those radios alone and for [the kinds and what each takes](operation:get-api-jobs). An agent reads
jobs and sets none. The page asks before it takes a radio from its job, and says who has it.

## What a listening job holds

Its station is the job's, and not only its band. Whoever chooses another frequency or another receiver there is asked
whether to **take over**, also inside the band; the gain and the volume stay free. After a take-over the radio is on its
station again. The page starts the sound when you press **Listen** on the card, never by itself, and one radio sounds at a
time. Left alone, the middle of the band is put beside the station, because the radio's own spike stands in the middle.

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
[request](operation:get-api-readings) away, and an agent asks the tool [`readings`](tool:readings). In the page
they stand under **Its job**, the newest first, each with its time and with a link to the page of its device.

**A restart of the server forgets the readings**: they are kept in memory only. So does another job, and a changed
`keep` or `protocols` makes it another one. A job that is stopped, or whose radio was tuned elsewhere, keeps what it
has until it is too old.

A device has only the number this job gave it, in the order they were heard. What it sends of itself on the air is
never given out, here as in the page, so after its radio started again the same thermometer is a new device. Car
keys, rolling codes and tyre sensors are not among the protocols.

## How far back the shelf reaches

Two bounds hold at once, a number and an age, and it depends on the air which of them bites. [Little, 1961](#ref-little1961)
proved a law that holds for every queue and every shelf, however things come and go: what stands on it is as much as
comes in a unit of time, times how long each thing stays.

$$
n = \lambda\,t
$$
<a id="eq-little"></a>

Here $\lambda$ is how many readings come in an hour, $t$ how long one of them is kept, and $n$ how many are there. With
the bounds $n_{\max}$ and $t_{\max}$ the shelf reaches back by

$$
t = \min\!\left(t_{\max},\; \frac{n_{\max}}{\lambda}\right)
$$
<a id="eq-back"></a>

One thermometer that sends every minute brings 60 readings an hour. A thousand of them are used up after 16.7 hours, so
the day is never full. With twelve such devices the shelf reaches back an hour and a half. If you want to know in the
evening how cold it was in the morning, name the protocols you want, so that the neighbours' devices take no place, or
raise the number.

There is a second loss, and it happens on the air. None of these devices listens before it sends. [Abramson, 1970](#ref-abramson1970)
computed what becomes of messages in such a crowd. If a message lasts $\tau$ and $m$ devices send one every $T$, a message
arrives unharmed only if no other one begins within a length before it or after it:

$$
p = e^{-2(m-1)\tau/T}
$$
<a id="eq-alone"></a>

With twelve devices, a message of 200 ms and a minute between them, 7 in 100 are lost, with sixty devices a third.
Therefore the devices repeat what they say, some of them many times in a row, and the job takes the repetitions for
one reading. A gap in the record of a sensor is no sign that it is broken.

<!-- lab:shelf -->

## What a scan finds

A window is as wide as `tuning.rate`. The radio stands in each for `look_ms` milliseconds, {{job_look_ms}} unless you
say otherwise, and goes on. A second pass is laid half a window aside, because a radio does not hear well at its own
middle and at its edges. What it never looked at is said to be unknown, not quiet. The range is yours to choose, up to
{{job_windows}} windows; a radio that cannot reach a part of it says so, and the scan ends there.

Open the page on that radio: beside the band's own view it has **Scanned range**, with how far the scan is and every
signal it found. A find leads on to its sound, to the page of its band, and to the grounds on which it is called what
it is. Over HTTP the same are [how much was looked at](operation:get-api-survey),
[the signals](operation:get-api-emissions), [what is new and what is gone](operation:get-api-changes) and
[one frequency](operation:get-api-explain); an agent asks the tools [`survey`](tool:survey),
[`emissions`](tool:emissions), [`changes`](tool:changes) and [`explain`](tool:explain).

**It moves the radio.** While somebody listens it stands still, and goes on {{job_left_s}} s after they stop. Who only
looks at the spectrum sees it jump. To tune it, or to hear a find, **take it over**: the scan keeps what
it found, waits, and goes on when you give the radio back.

A name in a find comes from the air, where anybody can send one. What it found is kept in memory only, so a restart
of the server forgets it.

## The chance of being there

A scan is in one place and nowhere else. How long is it away? Of each window only the middle four fifths are used,
since the filter of the radio falls off at the edges. A range of the width $D$ with windows of the width $R$ therefore
takes

$$
w = 2\left\lceil \frac{D}{0.8\,R} \right\rceil + 1, \qquad t_w = w\,t_l
$$
<a id="eq-pass"></a>

windows for the two passes together, and with a look of $t_l$ the time $t_w$. The one that is over belongs to the second
pass, which begins half a window later and must still reach the end. For the FM band, as in the example, that is 9
windows of 8 MHz and four and a half seconds. For 40 MHz with windows of 2 MHz it is 51 windows and 26 seconds.

Now a sender that speaks for the time $b$ and does so once every $T$, whenever it likes. One look catches it if any part
of the call falls into it. The chance for that is

$$
q = \min\!\left(1,\; \frac{b + t_l}{T}\right)
$$
<a id="eq-look"></a>

[Koopman, 1956](#ref-koopman1956) wrote the theory of such searches for aircraft that look for ships. His first
result is as simple as it is unwelcome: looks that know nothing of each other add up to certainty only slowly. After $k$
of them the sender has been seen at least once with the chance

$$
P = 1 - (1 - q)^k
$$
<a id="eq-seen"></a>

A pass looks at most frequencies twice. A handheld radio that speaks for 5 s every five minutes is found within
an hour almost surely, although one pass catches it only in 4 cases of 100. One that calls for a second every half hour
is found in one case of five. A beacon that never stops is found in the first pass.

Two things follow from this:

- **Longer looks do not help much with short calls.** A look twice as long sees a little more, and the pass takes twice
  as long. What helps is a wider window or a smaller range.
- **What a scan did not find may well be there.** The answer of [`survey`](tool:survey) says how often it looked at each
  part. Read it before you say that a frequency is free.

If you already know where the sender is, do not scan. Give the radio a job that watches or decodes. It stands still and
misses nothing.

<!-- lab:rounds -->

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

A radio can stand on one band only, so whoever tunes it decides for all. Two who share such a thing need an order in
which they come, and [Hoare, 1974](#ref-hoare1974) gave the usual one its form: one place that holds the thing, and rules
there for who may have it and who waits. Here this place is the server. Neither the page nor the job talks to the radio
past it.

A job that is saved takes the radio from nobody: it starts when nobody has used it for {{job_left_s}} s.
**start** does not wait, and tunes the radio at once. A program that takes only what is received anyway reads
`/api/stream?holds=0`, and no job waits for it. The tools of an agent do so until the agent takes the radio over.

A radio at work stays on its band. Whoever may tune can listen to any channel **inside** that band and set the gain,
and the job goes on; only a job that listens keeps its channel too. A tuning that would leave the band is refused with the job's name, and the page asks whether to
**take over**. So is one that puts a voltage on the antenna, even with the admin key: a job keeps the device open with
nobody there, and the voltage would stay on. Then the job is paused and everybody sees by whom.

The radio goes back to its job when you press **Give back**, when nobody has used or tuned it for {{job_gone_s}} s, or
{{job_hold_min}} minutes after the last tuning, even if you still listen: a tab left open must not end a job for good. The
page counts the minutes, marks the last five, and **Keep it** begins them again.

Such a loan with an end is called a lease. [Gray and Cheriton, 1989](#ref-gray1989) introduced it for computers that share
files, and for the same reason: whoever has borrowed something may vanish without a word, and then nobody can be asked for
it back. If a lease lasts $t_s$ and was last renewed at $t_0$, the latest moment at which the job has its radio again is

$$
t_{\mathrm{back}} = \min\bigl(t_0 + t_s,\; t_1 + t_g\bigr)
$$
<a id="eq-lease"></a>

where $t_1$ is the last moment at which anybody read the radio and $t_g$ the short time for somebody who has left. The
borrower needs to do nothing for it, and need not even be alive.

The job then begins from what the radio itself starts with, and not from what was tuned meanwhile: the band, the gain and
the switches of whoever had it are gone, and a switch that puts a voltage on the antenna is off.

A receiver the job names has its own defaults for everything the job does not say, however the radio itself is saved. The
API tells all of its settings in `receiver`, also while somebody else has the radio.

Over HTTP a [tuning](operation:post-api-tune) carries `"take": true`, and `{"give": true}` gives the radio back. An
agent has `take_over` and `give_back` in the tool [`tune`](tool:tune).

## When the server is replaced

A job this server does not know, from a newer one or with a protocol that has another name now, stays in the file as it
is. Its radio runs without it and says so; the other radios notice nothing. A server from before there were jobs is
stricter: it refuses the whole file. Before you go back to one, remove the jobs with `waveglass radio job garden
remove`, or restore the file `radios.json.before` if it has none.

## What a job never does

It never puts a voltage on an antenna, and it never transmits: a tuning that names either is refused when it is
saved, and once more before it runs. That no antenna gets a voltage, that a stopped job never holds a radio, and
that what passes without a take-over leaves a listening radio on its station,
is [proven in Lean](file:proofs/Waveglass/Jobs.lean), as it is that [the form offers no such switch](file:proofs/Waveglass/JobForm.lean), and so is
[the bound of what it keeps](file:proofs/Waveglass/Readings.lean),
and that [a scan never leaves its range](file:proofs/Waveglass/Scan.lean); the server's tests replay the proofs' own cases.

## Limits

- A job of today records no samples and no sound, and what it keeps does not survive a restart of the server.
- The labs take every sender for one that speaks when it likes. Real ones answer each other, and many speak more by day
  than by night. A scan at noon says little about midnight.
- They count a call as seen if any part of it fell into a look. A weak or very short one may still go unnoticed in the
  noise, so the true chance is lower.
- The time of a pass is the time of the looks. The way from one window to the next comes on top, and it depends on the
  radio. The scan measures it and says how long a pass really takes.
- Two devices that speak at once are not always both lost. If one is much stronger, it is often read all the same.

## Conclusion

A job turns a radio from an instrument into a guard. It does one thing, and says at any time whether it is doing it.
What it brings home is limited in two ways that no program can remove: it hears only where it stands, and it keeps only
what has room. Both can be reckoned beforehand, and a job whose bounds one knows is worth more than one that promises to
miss nothing. Whoever needs the radio in the meantime may have it, and need not think of giving it back.

## References

<!-- references:begin -->
1. <a id="ref-little1961"></a>J. D. C. Little: [A Proof for the Queuing Formula: L = λW](https://doi.org/10.1287/opre.9.3.383). *Operations Research* 9(3), 383-387, 1961.
2. <a id="ref-abramson1970"></a>N. Abramson: [The ALOHA System](https://doi.org/10.1145/1478462.1478502). *Proceedings of the AFIPS Fall Joint Computer Conference* 281, 1970.
3. <a id="ref-koopman1956"></a>B. O. Koopman: [The Theory of Search. II. Target Detection](https://doi.org/10.1287/opre.4.5.503). *Operations Research* 4(5), 503-531, 1956.
4. <a id="ref-hoare1974"></a>C. A. R. Hoare: [Monitors](https://doi.org/10.1145/355620.361161). *Communications of the ACM* 17(10), 549-557, 1974.
5. <a id="ref-gray1989"></a>C. Gray, D. Cheriton: [Leases: an efficient fault-tolerant mechanism for distributed file cache consistency](https://doi.org/10.1145/74851.74870). *ACM SIGOPS Operating Systems Review* 23(5), 202-210, 1989.
<!-- references:end -->
