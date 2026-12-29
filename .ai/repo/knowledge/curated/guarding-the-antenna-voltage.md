---
schema: knowledge/v1
id: guarding-the-antenna-voltage
kind: knowledge
class: lesson
title: "Guarding the antenna's voltage: an approval belongs to a radio and its driver, every way in has its own test, and a claim is refuted only by its own request"
description: "Before changing who may turn on a switch, what an import or a change of a radio keeps, or the names a tuning reads."
status: verified
epistemics: observed
date: 2026-12-29
tags:
  - safety
  - drivers
  - testing
about: "native/server/drivers.rs"
route: project
provenance:
  origin: authored
---

# Guarding the antenna's voltage

Learned in three review rounds of one change (`docs/consensus/2026-12-29-antenna-voltage/decision.md`). Each point got past
the tests of the round before it.

**An approval belongs to a radio and its driver.** What an admin stored in `device` was known again by the radio's
id alone, so an import that gave that id another driver carried it to other hardware, where the same word may be a bias
tee. Compare the driver too before anything stored counts as known.

**Two ways to the same state are two tests.** `PATCH` with another driver already dropped it, `PUT` did not. Add a case
for each of `POST`, `PUT`, `PATCH`, the stored start, a job and the relay, or show that they run through one function.

**A claim is refuted by its own request, not by a similar one.** "A switch called `rate` loses its off" was held refuted
because `{"rate":true}` alone was refused. The request that the reviewer meant had the sample rate beside the switch going off,
and it left the voltage on. Send the literal request, and write down the one that was sent.

**A dropped "off" is worse than a refused one.** The sender reads 200 and believes the voltage is off. A test that
expects `{}` for a request that said "off" pins the defect.

**Keep what is known, do not drop what is known to be bad.** An import lost the names that were on a list and kept the
rest, which the next driver could know. It now keeps a tuning's own words and what the driver's record has.

**A test that sends hundreds of tunings meets the bound on tunings a second.** On a loaded machine the next request is
answered 429, which is no verdict: the test waits and asks again, and the program's bound stays.

**A stored start counts from the next start, so a test starts the radio again.** An import leaves a radio that the server
had switched on, and its process starts at once. A `PATCH` of `start` alone sends a running radio no order
(`Supervisor::apply`), as the setup page says. A test that changed the start right after such an import passed when the
change came before the radio had read its start, and failed when it came after: 8 of 30 runs, ten side by side. It now
waits until the radio is up, switches it off with the new start and on again. A longer wait would never have helped.

**A radio that does not answer is another case than one that answers without its switches.** Only the first leaves the
judging without a word, and the tuning counts as a voltage then. `deaf_to_switches` in `native/server/tests/front.rs`
passes everything on to a real radio but that one question, so the case happens on every run.

**A line that only a killed program ran has no reading.** `Program` in `native/server/tests/` kills its bridge, and a killed
process writes no coverage: the refusal of a tuning judged for another radio was tested through the relay and still
counted as never run in `web.rs`. A line of a bridge needs one test that runs `Own` in its own process as well.
