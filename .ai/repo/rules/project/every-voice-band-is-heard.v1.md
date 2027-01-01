---
id: project.every-voice-band-is-heard
version: 1
kind: rule
title: Every band where a voice can be tuned in is heard by a test
description: The owner's order of 2026-12-29. test/voice-bands.test.mjs sends a voice as each band with sound is used and receives it as the page does; a band with sound and no case, or a case of a band that is gone, is refused.
statement: Keep every band that gives sound (bands/*.rhai and the uses of the frequency plan) heard by test/voice-bands.test.mjs, with the receiver, width, rate and dial the page itself takes for it; derive the bands from their records and never list them by hand; when a band brings a receiver nobody there can send for, add its sender in the same change; never lower the judge's bounds so that a band passes.
status: active
class: blocking
depends_on: [project.new-code-tested@1]
tags: [testing, dsp, bands, quality]
---

# Rationale

On 2026-12-29 the owner required this to be verified for every band with sound that is not encrypted and has something to
tune to, covered by tests and enforced. A receiver was tested by itself, but no test said that the band a reader opens takes the right one: a
wrong mode in one line of a record would have been silence on that band and green in CI.

# Required behaviour

- `test/voice-bands.mjs` derives the cases from `server/modules.json` with the page's own code. No band is named there.
- How the voice of a band is sent is said by the frequency plan's use at the dial (`allocations/uses.rhai`), or by the
  knowledge base where the plan names none, never by the band's own record: a record with a wrong receiver fails.
- The voice is made in the test, by algoglyph's transmitter, with seeded noise. No person is recorded.
- It is received by the page's own Worker program (`src/dsp.js`) and judged by what was said: its tones over
  everything else, each syllable, and the pause.
- For each band of `bands/`: heard, far over the same receiver on noise alone; silent in noise and open for the voice
  with the squelch on; refused in another receiver and with the dial a channel aside.
- The judge refuses noise, silence, a carrier with nothing said and a hiss that comes and goes, each by a test.
- `voices()` and `sidebands()` give the same bands to a suite on a real radio, so there is one list.
- A band that is only looked at (`audible: false`, or a profile without sound) has no case; the run names them all.

# What it does not do

It proves the receiver and its settings on a fair signal, not that anybody sends there, nor how a real antenna and
tuner behave. A band of the frequency plan is judged by its voice against
noise alone; the squelch, the other receiver and the dial aside are tried on the bands of `bands/`, whose receivers
are the same. Some networks in a band of the plan are digital or encrypted today: such a signal is not heard, and is
no case here.

A filter that is only too narrow or too wide for a band can pass: a voice through it is worse and still a voice. CB is
sent in FM alone, though its channels 1 to 40 may carry AM and sidebands; those receivers are heard in cases of their own.

# Failure behaviour

The suite exits 1 and names the band and what was heard, or the band without a case. CI's deploy needs the job that
runs it (`build`), and the hooks run it before a commit and a push that touch what a band is received with.

# Verification

```sh
node test/voice-bands.test.mjs
```
