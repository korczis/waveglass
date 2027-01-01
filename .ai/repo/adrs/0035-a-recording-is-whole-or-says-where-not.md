---
schema: adr/v1
id: adr-0035
kind: adr
title: A recording is whole, or says where it is not
status: proposed
date: 2026-12-30
tags:
  - audio
  - remote
provenance:
  origin: authored
---

# ADR 0035: a recording is whole, or says where it is not

## Context

The page offered WAV and FLAC as "Exact". The recorder wrote what the player played. Over the internet a block that is
late is dropped, which is right for listening: on a real line 3.4 % of the sound was missing in 439 seconds, with
pauses of up to two seconds. The player also puts silence in where it runs dry and lets a surplus go. Nothing of that
stood in the file or on the page.

## Decision

- **A sample has a number, given where it is made.** `native/core/sound.rs` puts a head of 28 bytes before each block:
  the run, how many samples, the number of the first, and when the last was made. A block that is missing is known by its
  number, with its place and its length. `proofs/Waveglass/Whole.lean` holds that however many blocks are lost, repeated
  or late, the recording is as long as the sound was, and that one without a mark is of one run and lacks nothing up to its last
  block.
- **A retune is no gap.** While the radio settles, no sound is made, so no number is given, and the first sample after
  it has the next one. What the page tells as a gap was made and lost. Samples that went by while nobody listened have
  their numbers, so they are not taken for a retune. When the device itself lost samples it does not say how many: a new
  run begins, and the length of that gap is reckoned from when the samples came by the radio's clock and called "about".
  Another run always leaves its mark: where the clock says nothing, the time that passed for the listener does, and where
  that says nothing either, the length is told as not known.
- **A run is never the one before it.** It is the microsecond it began in, and one more where two begin together. In seconds,
  as it was first, a radio started again at once gave the same number twice, and its new sound was taken for sound that
  was there already. The page does not rely on it alone: numbers that go back while the radio's clock goes on are
  another run to it.
- **The live sound goes on as it did, and what it lost is asked for again.** A second copy of the sound over a channel
  that loses nothing would take another 1.5 Mbit/s all the time and hold up the first. So only what is missing is sent
  again: one piece at a time, a tenth of a second long, 19 kB. With a second, which was tried first, a listener on a line
  with single losses had 2.5 and 3.1 s of silence in 20 s, and 0.6 without the pieces. Only where much is owed are the
  pieces longer, 0.4 s at the most: as long as it takes that all of it comes in half the time the radio still keeps the
  oldest of it. They double from answer to answer up to that, and are a tenth again at any loss or delay. Where no live
  sound has come for three seconds there is none to hold up, and they grow to the largest.
  `native/server/tests/whole.rs` holds what they cost the live sound to half a second in 20, by the silence a listener
  has with the page's cushion. It is judged on connections that live: an easy line, a short pause, a line that takes
  little more than the sound, and two lines with single losses. On those two it is the mean of six pairs of recordings,
  with the pieces and without: which packets are lost is another draw in each recording, and one loss at a bad place is a
  second of silence either way. [What was measured](#what-the-pieces-cost-a-listener) stands below. The asking goes on
  a channel of its own that is reliable and ordered, and only while the live sound flows and for half a second nothing
  was lost and nothing came more than 0.3 s later than the quickest block: a sound that comes late is the first sign of
  a line that is full. On a line that is never calm this would leave
  the file for ever. So two seconds after a recording ended the smallest pieces are asked for all the same.
- **The end has to be proven.** A block that came last does not say that nothing was lost behind it. So a recording has a
  moment at which it ends: what the radio had made by the press of Stop, less the way of a quick block, by the radio's
  own clock and to the sample. Nothing made later is taken, also where the radio is being retuned meanwhile. Whether
  everything up to there has come is said by the next block of the live sound, which needs no question, or, where none
  comes for 0.3 s, by the radio: every answer ends with where its numbers stand. Nothing made meanwhile (a retune, no
  station chosen) is nothing missing; what was made is asked for. Where neither comes, the time since the last block is
  a gap, "about", and the page and the file say that the end could not be checked. No length is too short for that: a
  first version let 0.3 s pass unsaid, and two seconds where nobody could be asked.
  A radio nobody listens to lets go of its sound. So whoever stops listening or chooses another radio while a recording
  still waits has the sound go on unheard, five seconds at the most; then the recording says what is missing. The beginning is held to the last block before the recording. The card says at once how long nothing
  has come.
- **No number is believed beyond the time that passed.** A gap is never longer than the time between the two blocks here,
  and two seconds for the network, and all of them together no longer than the time that passed and those two seconds:
  many blocks that claim a little each add up to nothing more. One of more than ten minutes, a computer that slept,
  is told and not written: the file would be gigabytes of silence. Shorter ones are written ten seconds at a time, so
  that the page goes on.
  Where blocks are put together without a clock (`joined`: the MCP tool, the tests) the reader says how many samples it
  wants, and no more than ten minutes of them all are silence, also for a reader who sets no bound; what is longer is
  told and not written. So a radio, or whoever stands for one, makes nobody allocate by a number.
- **A radio without numbers is not compared over its streams.** It is counted here, from 0 on each connection.
- **Everything has a bound.** An answer has fifteen seconds and a number of bytes that fits the question, on the page over
  HTTP and over the internet, and between two servers, however slowly it drips. One question of a recording is under way
  at a time; one that is given up is called off, over the internet with the channel it went through, and there are four
  at the most. The gaps are told one by one up to 10 000, and the rest is counted. Bytes that are no numbered sound end
  the stream that brought them and are not gathered.
- **The page's own receiver counts what it made.** It takes the channel in blocks of its own length, so a rest of the
  samples always waits. The rest outlives a connection, and is heard before a gap is counted: otherwise up to one block
  was lost at each loss without a word, and the gap stood too early.
- **Nothing waits for ever.** A question nobody answers is given up after fifteen seconds and asked again while the
  recording runs. A recording that ended closes with what came: the place of what did not is a counted gap. Until the
  file is there, the page asks before it is left. The tool `listen` asks for no more pieces once fifteen seconds have passed,
  and a radio that does not answer one question is not asked the next.
- **The radio keeps the last minute**, 11.5 MB at most, in memory alone. It is emptied when nobody has listened for
  the time after which the device is let go of, and when the device is. A piece that would be older by the time it could
  come is not asked for, nor one from before the first block of a connection over the internet: of a long hole its end is
  asked for, which can still be had.
- **The recorder takes the source's own blocks**, before the player pads, drops or mutes any. What stays missing is
  silence of its length. The page says "whole so far" or how many gaps while it records, and after it "Exact" only where
  there is none and the end is proven. A WAV has a mark and a length on each gap (`cue `, `LIST adtl`) and a remark; a FLAC has the remark and
  `WAVEGLASS_GAPS=<first sample>+<count>,...`. Opus and AAC are encoded by the browser from what it plays, and are called
  that. A length nobody knows is `?` there, and a gap left out of the file says so. The first 10 000 gaps are
  written one by one, and the remark counts all: a radio may claim a gap before every sample, and a block of FLAC holds 16 MB.
- **Every way says the same.** `?numbered=1` on `/api/audio` and `/api/iq`, `/api/audio/again`, the channels `sound` and
  `again` of a radio over the internet, the position on the WebSocket, the page's own receiver, the simulator and a
  HackRF in the browser count alike. The tool `listen` answers with `gaps`.
- **Older programs go on as before.** Without `numbered=1` the bytes are those they always were. A radio that sends none
  is recorded as it comes; the page says that it does not know what was lost, and `gaps` is null.

## Who may ask

`/api/audio/again` is listening. Whoever may not hear a radio may not ask it for this either; where a radio is private,
the route needs what the sound needs, and a route nobody named stays closed.

The store holds sound from before somebody began to listen. Over the internet the radio's side remembers the first block
it gave to each caller and answers with nothing older. Over HTTP a question carries no memory of who asked, so there up
to a minute from before can be had by whoever may listen at that moment. It is acceptable because the store exists only
while somebody listened within the last few seconds, and `/api/recording` gives the same person the last thirty seconds
as samples already. To bind it to what a listener's own stream began with, the server would have to give each stream a
ticket, keep it with its first block for a minute after the stream ended, take it with every question, and pass it through
the worker and the page's server: about a hundred lines in four modules, and state for each listener. While
`/api/recording` stands beside it, that would keep nothing from anybody.

## What is promised, and what is not

Promised, of a WAV or a FLAC from a radio that numbers its sound: every place where something is missing is told on the card
and in the file. It is silence of its length, and then the recording is as long as the sound. Two kinds of gap are told
and have no silence: one of more than ten minutes, and one whose length nobody knows. Past the first 10 000 gaps only
their number and their sum are told. Opus and AAC are what was played, and nothing of this holds of them. A connection that dies ends the recording in a gap to its end, never in a file called exact.
What was lost on the way comes back bit for bit where the radio still has it and the line carries it.

Not promised:

- **That the live sound returns after an outage.** Measured on 2026-12-30. In Chrome it returned by itself, 2 to 5 s
  after outages of 4 to 15 s. Between two peers of the Rust library, on two lines without other losses, it took longer
  after four seconds in which nothing passed: 9 s once and 52 to 55 s three times, all four with the repair; in the
  four runs without it, not within the minute that was recorded, while packets went both ways. So it is the connection
  that does it, not the repair. Its mending is a change of its own (`fix/sound-returns-after-an-outage`), and the
  test that asks for it here is written and ignored until then, with its bounds as they were.
- **That a long gap is whole on any line.** The largest piece brings 0.4 s of sound in the time there and back, so where
  that is much more than 300 ms, or the line is hardly ever calm, the radio lets go of the end of a long gap first.
- **That what the repair costs a listener is known after such an outage.** There is no live sound then to judge it by.
- **That a recording over a sound that is dead for more than a minute is whole.** While no live block comes the page
  does not know what it misses of that time and asks for nothing of it, also where the second channel works. It asks when
  the sound returns or the recording ends, and the radio has the last minute then. What is older is a
  counted gap. With the times measured in Chrome this concerns
  outages of about a minute and more, not the short ones.

## What the pieces cost a listener

Measured on 2026-12-30: silence in a recording of 20 s with the pieces, less the silence of the same line without them,
in seconds. Six seconds of each were asked for again, with a longest piece that was the same all the time. Up to twelve
recordings ran at once. Every file with the pieces was whole.

| Line | Longest piece | Pairs | Mean | Worst | Above 0.5 s |
| --- | --- | --- | --- | --- | --- |
| easy | 0.4 s | 1 | 0.01 | 0.01 | 0 |
| a pause of 300 ms | 0.4 s | 1 | 0.04 | 0.04 | 0 |
| narrow, 400 kB a second | 0.4 s | 1 | 0.00 | 0.00 | 0 |
| near: 0.5 % lost, 40 ms there and back | 0.4 s | 6 | 0.20 | 0.66 | 2 |
| near, first run | 0.4 s | 12 | 0.07 | 0.75 | 3 |
| near, first run | 0.2 s | 12 | 0.05 | 1.08 | 2 |
| near, second run | 0.4 s | 12 | 0.12 | 0.74 | 4 |
| near, second run | 0.1 s | 12 | 0.02 | 1.27 | 1 |
| far: 0.1 % lost, 100 ms there and back | 0.4 s | 6 | -0.04 | 0.81 | 1 |
| far, first run | 0.1 s | 12 | -0.01 | 0.02 | 0 |
| far, second run | 0.4 s | 12 | 0.16 | 1.07 | 4 |
| far, second run | 0.2 s | 12 | 0.02 | 0.85 | 2 |
| far, second run | 0.1 s | 12 | -0.19 | 0.01 | 0 |

One pair differs from another by up to a second and more by luck alone, so a mean below nothing is luck and no gain. But
of 24 pairs with 0.1 s on the far line none was dearer than half a second, and of 18 with 0.4 s five were; near it is
one of 12 against nine of 30. So a tenth of a second is the size.

## How fast a long gap comes back

One question is under way at a time, so a piece of 0.1 s brings no more than 0.1 s of sound in the time there and back.
Reckoned with the page's own code on a model of a line that loses nothing but the gap: seconds that are lost for good of
a gap, because the radio, which keeps a minute, let go of them before they were asked for. The last column is the rule
above, with the longest piece it came to.

| There and back | Gap | 0.1 s | 0.2 s | 0.4 s | The rule |
| --- | --- | --- | --- | --- | --- |
| 40 or 100 ms | 5, 20, 40 s | 0 | 0 | 0 | 0 |
| 200 ms | 5 s | 0 | 0 | 0 | 0, with 0.1 s |
| 200 ms | 20 s | 0 | 0 | 0 | 0, with 0.2 s |
| 200 ms | 40 s | 10.3 | 0 | 0 | 0, with 0.4 s |
| 300 ms | 5 s | 0 | 0 | 0 | 0, with 0.1 s |
| 300 ms | 20 s | 0.3 | 0 | 0 | 0, with 0.3 s |
| 300 ms | 40 s | 20.3 | 0.7 | 0 | 0, with 0.4 s |

With 0.3 % of the blocks lost beside it the rule lost nothing either; 0.1 s lost up to 25.6 s and 0.2 s up to 11.9 s. No
constant is right for both tables, so the size follows from what is owed. `test/whole.test.mjs` holds the page to it.

## What stays a gap

- A pause of the line longer than the radio keeps, and what is lost at its end.
- A connection over the internet that had to be made anew. It is another caller to the radio, so what fell between is
  counted by its number and not asked for again.
- What a HackRF drops inside itself on the way to the browser is not reported to the browser; only transfers that failed
  are counted.
- What is still missing fifteen seconds after a recording ended and no more pieces come.

## What is proven, and what is tested

The proof is about the numbers: the steps between blocks of one run, that a change of run is never unmarked, the pieces and
the store. It says nothing about clocks, timers and the order in which a network answers. For that `test/whole.test.mjs`
drives the page's own code over lines made from a seed (losses single and in a row, delays, doubles, a dead line, retunes,
a device that lost samples, questions nobody answers) and holds one property on all of them: what is written is what the
radio made, except where a gap says otherwise. `native/server/tests/whole.rs` drives the real peers over a line that loses
packets, with a copy of the rules by which the page asks: losses, pauses, a radio that forgets, a connection that dies.

## Consequences

- A new way to hear a radio must pass the heads on, or say that it has none (run 0).
- `native/server/examples/whole.rs` measures what a line with a given loss and delay makes of a recording, with the
  repair and without, and what it does to the live sound.
