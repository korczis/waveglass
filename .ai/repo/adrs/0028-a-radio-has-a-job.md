---
schema: adr/v1
id: adr-0028
kind: adr
title: A radio has a job, so several radios work at once
status: accepted
date: 2026-12-26
tags:
  - devices
  - radios
  - jobs
  - selector
provenance:
  origin: authored
---

# ADR 0028: a radio has a job, so several radios work at once

- Input: the requirement of 2026-12-26: several radios are used at the same time, each for something else, so the way
  through the page has to change.
- The owner decided the same evening:
  - A radio's job runs on the server, for good.
  - Several running radios are shown as an overview with a detail.
  - One radio is heard.
  - Who tunes a radio that has a job takes it over first. It narrows an earlier decision that tuning is open: it stays
    open, after one more step, on a radio with a job.
- What the owner decided is those four points. The rest was drafted from them and from the review of the two
  sessions that build it, and may change with what they find.
- Builds on ADR 0015 (one server, many radios), ADR 0021 (devices are data) and ADR 0026 (receivers are profiles).
- Amends ADR 0008: `take()` is no longer the only way from one radio to another. Its rule that a page never
  tunes, plays or asks for a permission on load stands.

## Context

The server runs up to 32 radios, each a process with its own tuning. The page does not follow it. It holds one
source (`state.src`), one player (`state.player`) and one current device (`gear.current`), and choosing another
radio closes the first. A radio also exists only while somebody reads it: the engine lets the device go 3 s after
the last reader left (`native/radio/engine.rs`, `idle`). So a second radio cannot be left to watch 433.92 MHz while
the first is listened to, and nothing is received with no page open.

## Decision

1. **A job is data in the radio's record.** It says what the radio is for: `listen`, `watch` (a band's spectrum),
   `decode` (protocols), `scan` or `record`, with a tuning, a profile and the job's own parameters. The kinds are a
   registry, so a new kind adds a record and its code, and no branch in the page. A radio has one job or none.
2. **The server runs the job, with no page open.** The job is a reader like any other, so the engine keeps the
   device. It starts again after a restart of the server or a replug. Its state is one of: off, starting, running,
   paused, elsewhere, failed with a reason. Off is stored with the job (`on: false`), so a stopped job stays stopped.
   A job never transmits and never switches an antenna's voltage, whatever its parameters say. Saving a job takes
   no radio from somebody who uses it: the job waits until they are gone for 5 s, so
   that a page loaded again does not count as gone.
3. **Results outlive the page.** What a job decoded, heard or recorded is kept within a bound of size and age that
   the job names, and is read through the API, MCP and the page. `watch` keeps its last spectrum summary and the time.
4. **A tuning belongs to the job.** Retuning a radio that has a running job is refused with the job's name, over
   HTTP, MCP and remote access alike. Who may tune can **take over**: the job is paused, everybody sees by whom, and
   it goes on when it is given back, when the one who took it has been gone for the time the job names, or at an
   upper bound the server sets, so a tab left open holds no job for ever. After a restart nobody holds a radio.
   Listening inside the band the radio already receives takes nothing over.
5. **Open, shown and heard are three things.** Any number of radios may be running, one is shown in detail and one
   is heard. Showing another radio changes neither the sound nor any job. Closing a detail stops nothing.
6. **The page opens on what runs.** Each radio has a card: its name, its job, its state in words, a small spectrum
   and its last result. A card leads to the radio's detail, which has an address of its own. With one radio and no
   job the page looks as it does today. On a page with no server the cards come from the rendezvous, and a job
   nobody told the page of is said to be unknown, not absent.
   **A card asks for a small, slow spectrum; only the radio shown in detail sends the full one.** Three cards must
   not cost three full streams.
7. **One radio is heard.** The bar of the sound names it. Choosing **Listen** on another moves the sound there.
8. **A radio in this browser works while the page is open.** A job for a radio on WebUSB or Web Serial has the same
   form and the same card, and the card says that it ends with the page. After a reload the browser wants a click before it opens the
   device again, so the card says **Connect again**, not that it failed.
9. **Changing a job is managing.** It needs the admin key, as every other change of a radio's record does. A guest's
   key reads jobs and results and changes none.

## Order of delivery

Each step is a pull request of its own, with its tests in a real browser and its proof where there is a law.

1. **Jobs on the server:** the record, the registry of kinds, `watch` and `decode`, the pause and the take-over, HTTP,
   MCP and the command line. Before the rates are set, what two radios cost the host is measured.
2. **The page without a single source:** a session for each radio in one store, with shown and heard apart. Nothing
   looks different yet, and today's tests hold.
3. **Overview and detail:** the cards, the address of a radio, the job's form drawn from its kind, in both languages,
   on a phone first.
4. **Results:** kept, searched and shown; then `scan` and `record`.
5. **Radios in this browser:** the same jobs for WebUSB and Web Serial.

## What has to be proved

- A radio never has two owners of its tuning.
- A job that was paused by a take-over is resumed once, and never while somebody holds the radio.
- No take-over lasts longer than the server's bound.
- No job, whatever its parameters, transmits or powers an antenna.
- Showing or closing a radio changes no job and not what is heard.
- Of any number of open radios, at most one is heard.

## Alternatives rejected

- **Several radios kept by the page alone:** quicker to deliver, but a job ends when the page is closed or the phone
  sleeps, and what was received is lost.
- **Full waterfalls side by side:** of no use on a phone, and each costs a full stream and its drawing.
- **A mixer of all radios:** more controls, and more data for each remote radio.
- **Two jobs on one radio:** they agree only while both fit one band. It can be added without changing the record's
  meaning, once one job works.

## Consequences

- A host with several radios has to run the Rust server for all of them. Replacing what ran before is the
  owner's to approve, and is asked separately.
- A radio whose job runs holds its device and its USB bandwidth, not only while somebody listens. A job that is
  off, elsewhere or refused lets the device go.
- Links that name a tuning keep working; on a radio with a job they offer the take-over instead of tuning.

## Since

Two things are no longer as they were decided:

- **The bound is one for all jobs.** Point 4 let each job name how long the one who took the radio may be gone. That
  time is now the server's, 60 s for every job, and a job names none.
- **Inside the band is not always free.** Point 4 said that listening inside the band the radio already receives takes
  nothing over. That holds no more for a radio whose job is `listen` or `scan`: another channel needs the take-over
  there, because the channel is the job, or because the scan leaves the band within a second.

What building `watch` showed (2026-12-26, `feature/radio-jobs-watch`):

- A job is **elsewhere** when the radio's centre or sample rate is another one. A change of the gain or of the FFT's
  size leaves it running.
- After the radio's process started again the job begins at once, beside an open page too: the process forgot what the
  page had tuned, and after a restart nobody holds a radio.
- A job is one of the radio's readers, so the number of `viewers` alone does not say that nobody uses the radio. The
  status says how many of them are jobs.
- Results are kept in memory until step 4. A job that comes with an import comes stopped.

The take-over (2026-12-27, `feature/radio-jobs-finish`). That a radio with a job is taken over first the owner had decided.
What follows are choices made while building it, each of them a value or a word that can be changed:

- **What needs a take-over.** Only `freq` and `rate` move a band, so a tuning is refused when it names another value of
  either than the job's. A channel inside the band, a gain and the FFT's size take nothing over. A band's own gain is
  the page's doing and nobody's hand, so opening a band brings it only with the take-over. A switch that powers the
  antenna does, with the admin key too: found in the review before landing, a voltage turned on beside a job at work stayed
  on for as long as the job ran, because the job never lets the device go
  ([proven](../../../proofs/Waveglass/Jobs.lean), `works_unpowered`).
- **One step.** The look at the job and the tuning happen under one lock of that radio, and the job tunes under the same
  one. So a radio never has two owners, and a slow radio holds up no other.
- **When it ends.** Given back; or nobody has read or tuned the radio for 60 s, long enough for a page that loads again
  or a phone that changes networks; or one hour after the last tuning, also for somebody who still listens. A tab left
  open would otherwise end the job for good. The page counts the minutes, marks the last five, and one press begins the
  hour again. The bound is the server's and one for all jobs, not a value of each job.
- **By whom** is one of four words: page, agent, remote, program. It is what the asker said and proves nothing, so no
  name is taken. Whoever may tune may also tune a radio somebody else took, and give it back.
- **A job begins from the radio's own start, not from what is in force.** Its driver's defaults, the tuning the radio
  is saved with, every switch that powers the antenna off, then the job's own words. A job that named only its band
  took the span, the gain and the switches of whoever had the radio before it, and a voltage turned on during a
  take-over would have stayed on with nobody there ([proven](../../../proofs/Waveglass/Jobs.lean),
  `begins_unpowered`). The radio's own process decides it, by the record it runs with.
- **Reading once counts as being there.** A program that asks for `/api/spectrum` or a recording now and then has the
  radio as much as one that holds a stream; an hour after the last tuning it goes back all the same.
- **A radio's process that starts again** while somebody has the radio leaves it theirs. A server that starts again does
  not: after it nobody holds a radio.
- **A job the server does not know** costs its radio the job and nothing else, and stays in the file word for word.

The scan (2026-12-27, `feature/radio-jobs-scan`). The exploratory scanner is to work live and to be part of the whole,
so that what it finds can be opened and looked into. Choices made while building it:

- **What it remembers is what an agent already asks.** The windows and the memory are `native/core`'s and
  `native/survey`'s, the same that answer `survey`, `emissions`, `changes` and `explain` about one band.
- **Who holds it still.** Somebody who listens, and for 5 s after, so a page that loads again loses nothing. Who only
  looks at the spectrum does not: a page left open would otherwise stop the scan for good.
- **A channel is a wish for the radio.** A job that stands on a band lets anybody choose a channel in it. A scan leaves
  the band within a second, so there choosing a channel needs the take-over, as a tuning does.
- **A step is conditional.** It names the number of the tuning its newest frame was received with (`expect`). When
  somebody tuned since, also past this server, the radio refuses it and the next frame decides. A frame names the
  tuning it was made by, never a later one.
- **What stops it for good** is a tuning the radio refuses, or a driver that would power an antenna. A lost answer or
  a driver's file that is being written is tried again.
- **Its time is counted between frames**, not read off the clock, so a clock set back does not stop it.

The job in the page, and `listen` (2026-12-28, `feature/jobs-in-the-page`). Several radios are to be used at
once, each for something else. Choices made while building it:

- **What a kind takes is data.** `server/jobs.json` names the fields of each kind; the page puts them together with the
  driver's record and the receivers, and the server refuses a name that is not there. A test holds the file to the
  server's own bounds, so a new kind, driver or receiver needs no code in the page.
- **A job is judged when it is saved, by the step that begins it.** Until now a radio that could not do its job failed
  later, in a line nobody read. The refusal names its field (`{ "error", "field" }`), and the form says it there. The
  judging is the radio's (`begins` in `worker.rs`), so `jobs.rs` stays free of the radio
  (`project.layers-stay-apart`).
- **The form offers no switch that powers the antenna**, not even a disabled one
  ([proven](../../../proofs/Waveglass/JobForm.lean)); the server refuses it besides.
- **A listening radio holds its station.** For the other kinds a channel inside the band is free. Here the channel is
  the job, so another one, or another receiver, needs the take-over
  ([proven](../../../proofs/Waveglass/Jobs.lean), `station_stays`). The gain stays free, as everywhere.
- **A receiver the job names is that receiver as it is.** A setting the job does not name is the receiver's default, not
  what the radio is saved with ([proven](../../../proofs/Waveglass/Jobs.lean), `a_named_receiver_is_its_own`), and
  `receiver` in what is told of the job says every one. A job that names no receiver has the radio's own, as it is saved.
- **The sound starts with a press.** A card's **Listen** is one; a page that is only opened stays silent (ADR 0008).
- **An agent reads jobs and sets none.** The tool `jobs` answers the kinds and who is at work. To manage radios takes
  the admin key, which no agent is given.
