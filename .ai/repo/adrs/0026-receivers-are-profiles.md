---
schema: adr/v1
id: adr-0026
kind: adr
title: What a radio receives is a profile, data that is installed while it runs
status: accepted
date: 2026-12-26
tags:
  - receiver
  - profiles
  - extensibility
  - rhai
provenance:
  origin: authored
---

# ADR 0026: receivers are profiles

- Input: a brief of 2026-12-26 on receiver profiles that are installed while it runs, their contracts and shared
  capabilities.
- Builds on ADR 0002 (the signal processing is algoglyph's), ADR 0006 (bands in Rhai), ADR 0017 (the radio in Rust).

## Context

WFM, NFM and AM were a closed list in `native/receiver.rs`, repeated in `src/dsp.js`, in the page's
controls (`mode === 'wfm'`), in the MCP tool, the band schema and the site's generators. A receiver with
another width or deviation needed a change in every one of them and a new build. Bands that Waveglass only
looks at (ADS-B, GSM, Wi-Fi) carried a mode all the same, as if they were demodulated.

## Decision

**A receive profile is a package of data.** A Rhai script answers one map: which compiled blocks receive and
how they are joined, the range and default of each parameter, and how it is presented. The script runs once,
when the package is checked. No script runs per sample. Since the amendment below a package may also carry
expressions, asked for a decision once a look or once a block.

| Part | Where | What it settles |
|---|---|---|
| Blocks | `native/profile/blocks.json` | the contract of each compiled receiver: input, outputs, rates, parameters, targets |
| Registry | `native/profile/lib.rs` | what is installed; immutable, named by a revision (a fingerprint of the content) and an authority (whose it is) |
| Resolver | `Registry::resolve` | a request becomes a plan with nothing left to decide, or every reason it cannot run |
| Choice | `native/profile/choice.rs` | what a listener set, across a change of profile, in the new form and in the old |
| Packages | `native/rhai/profile.rs` | a script becomes a record, with its line when it does not |

The server, HTTP, MCP and the page ask this one crate; the page has it as `profile.wasm`.

**Rules**

- **Whole or not at all.** A package is checked together with everything installed. Then the new registry takes
  the old one's place at once. A refusal changes nothing.
- **An explicit wish, else what was saved, else the profile's default**, and the plan says which it was.
- **A rate is never relabelled.** A link between blocks holds only when every rate the giver may have is one the
  reader takes.
- **A receiver is one block.** Filter, detector, stereo, RDS and de-emphasis are one compiled receiver, and its
  contract says `opaque: true`: a profile cannot rewire its inside. Splitting it is a change of algoglyph.
- **What gives no audio says so.** `waveglass.profile.analysis.spectrum` runs no receiver. The bands that are
  only looked at use it, and `hear` names what **Listen anyway** takes.
- **`waveglass.` ids and older names belong to the shipped profiles.** One's own begins with another namespace.
- **Where it was installed is where it runs.** A server's package needs its admin key and serves all its radios.
  A browser's package runs on the radios that browser drives, and a server asked for it says it has none.
- **`wfm`, `nfm`, `am` and the flat fields stay**, in links, memories, HTTP and MCP, as another way to say the same.

## Consequences

- A receiver built of the blocks there are needs no build, no restart and no change of the page.
- A new kind of demodulation still needs a compiled block, so a new build.
- `configuration` counts the tunings; a change sent with `expect` is refused (409) when somebody tuned since.
- A link or a kept station may name a profile that is not there. It is said, and the rest of it is tuned.
- A radio whose start names one starts without it and says so.
- The page grows by about 40 kB, compressed. The page's own radios (the simulator, a HackRF over USB) need
  `profile.wasm`, 164 kB compressed; a page of a server never loads it. The interpreter loads with the first
  package. A part that does not load is asked for again, and then the page says so.

## Not taken

- **A trait object per block and a general graph at run time.** One receiver and its sink are what runs today;
  an engine for graphs nobody can compose yet would be unproven code in the path of the samples.
- **WASM packages with code of their own.** They would run per sample and need a sandbox with a time bound.
- **A registry server or a marketplace.** A package is a file.

## Amendment, 2026-12-27: an expression in the place of a decision

The software is to be one in which everything can be overridden, hooked, intercepted and injected with Rhai.
The settings of a block do not reach what it decides while it runs: where the noise floor lies, when a channel
is heard, how far a carrier is followed. So a package may carry `rules`: for each of these decisions one
expression, which answers instead of the code.

| Rule | Asked | Is given | Answers |
|---|---|---|---|
| `floor` | once a look | `usual` (the floor at its places along the band), `median` | such a list, or one number for all |
| `squelch` | once a block | `usual`, `open`, `noise_db`, `level_db`, `tone_hz`, `off_hz`, `open_db`, `close_db` | whether the channel is heard |
| `afc` | once a block | `usual`, `before`, `off_hz`, `tone_hz`, `heard` | the correction, Hz |

`usual` is what would be decided without the rule. No rule at all is the usual decision, computed as before.

- **It only computes.** An expression, not a script: no statement, no loop, no function of its own, no file, no
  network, and no memory from one asking to the next. It has at most 256 bytes, 1,000 operations and a depth
  of 24 (`native/rhai/rules.rs`).
- **It cannot transmit and cannot change a device.** Its answer is one floor, one yes or no, or one number of
  hertz, checked before it is used: a level from −200 to 50 dBFS, a correction of at most 4 kHz inside the
  samples that are already there. No rule is asked for a gain, a frequency of the radio or anything sent.
- **What fails changes nothing.** Each rule is tried on two samples when the package is checked, and refused with
  the field `rules.<name>` when it is misspelt or answers a wrong type. One that fails later leaves the usual
  decision; the frame carries why (`rules.wrong`, `channel.wrong`) and the page says it under **Sound**.
  Where the page's interpreter itself did not load, it says the same with that reason; the next setting asks for it again.
- **It is shown before it is taken.** A package with rules is refused with `carries_rules`, and the expressions
  are in the refusal, until it is sent again with `accept_rules`. The page lists them and asks for a second
  press. A changed text is asked about again. A link names a profile by its id and carries no package.
- **One answer everywhere.** The server links the crate and the page loads it as `rhai.wasm`;
  `test/rule-cases.json` holds both to the same answers, and `proofs/Waveglass/Rules.lean` proves that the
  result is always one that may be done.

Not a rule: a filter, a detector or anything else per sample. The memory of a floor over time is signal
processing and belongs to algoglyph.

## Since

- Until somebody picks a receiver, a tune into another band takes the receiver of that band (ADR 0029).
- The receivers of speech take a squelch and follow their carrier, as parameters of their blocks (ADR 0031).
