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

- Input: a brief the owner brought on 2026-12-26 (session 55040cef-9306-4c3b-bdce-76538fe2c8d4), "dynamic
  receiver profiles, contracts and shared capabilities".
- Builds on ADR 0002 (the signal processing is algoglyph's), ADR 0006 (bands in Rhai), ADR 0017 (the radio in Rust).

## Context

WFM, NFM and AM were a closed list in `native/receiver.rs`, repeated in `src/dsp.js`, in the page's
controls (`mode === 'wfm'`), in the MCP tool, the band schema and the site's generators. A receiver with
another width or deviation needed a change in every one of them and a new build. Bands that Waveglass only
looks at (ADS-B, GSM, Wi-Fi) carried a mode all the same, as if they were demodulated.

## Decision

**A receive profile is a package of data.** A Rhai script answers one map: which compiled blocks receive and
how they are joined, the range and default of each parameter, and how it is presented. The script runs once,
when the package is checked. No script runs per sample.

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
