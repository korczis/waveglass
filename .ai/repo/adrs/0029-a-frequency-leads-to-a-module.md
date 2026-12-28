---
schema: adr/v1
id: adr-0029
kind: adr
title: A frequency leads to a module, and the module brings the rest
status: accepted
date: 2026-12-26
tags:
  - ui
  - bands
  - extension
provenance:
  origin: authored
---

# ADR 0029: a frequency leads to a module, and the module brings the rest

- Input, the owner's order of 2026-12-26: everything hackable, extensible and modular, by contract; "z url,
  ftekvence se dovodi cesta k module, tan ma vlastni decoder, parser, view, panel".
- The owner's answers the same evening (AskUserQuestion), each the first of the choices offered: a module's own
  panel is composed in Rhai from ready components ("Rhai skládá komponenty"); the first step is the resolver
  with today's bands carried over ("Resolver + airband").
- Builds on ADR 0006 (bands in Rhai), ADR 0009 (protocols are records) and ADR 0026 (receivers are profiles).

## Context

A band was found by its frequency and by the receiver in use together. 121.5 MHz in NFM was in no band at all,
so a link without `m=am`, or one press on another mode, lost the airband's view. Nothing said why a view was
shown, and a script could ask for a panel of devices where no decoder reads any.

## Decision

- **The frequency alone finds the module** (`src/modules.js`). The receiver follows from it.
- **The order is fixed and said on the page:** named in the address, opened by the reader, channel, part, span,
  centre in view. A script comes before a band of the frequency plan. `proofs/Waveglass/Modules.lean` proves
  that the best candidate is the one chosen.
- **The way is drawn, not only taken** (`src/band-path.js`). The owner, the same evening: "proste to musi byt velizce
  srozumitelne, intearaktivni, snadno pochopitelne, visalni". Five steps, frequency to view; each explains itself
  and each is the control of what it shows.
- **A band's script is the module's record.** There is no second kind of file. Its span comes from `parts` and
  `plan`, its decoders from the frequencies of `protocols/`; neither is typed again.
- **A module's stages must fit.** A panel that shows readings needs a decoder in the band that gives them. The
  build and the editor refuse a script without one, and a band of the frequency plan gets no such panel.
- **A module of one's own is written in the page** (`src/band-editor.js`), where none has the frequency or beside one
  that does. Its id is `own-<label>`. It is asked before the shipped ones, so it wins a tie; it stays in the
  browser, and travels as a `.rhai` file its reader opens on purpose.
- **A link carries a name and values, never a script** (ADR 0006), and its values win over the module's.

## Consequences

- A link with a frequency and no mode now takes the band's receiver, where it used to keep the radio's.
- **The receiver goes with the dial** (amended 2026-12-27). The first version only offered the band's own receiver on a
  tune by hand. The owner found three places that played noise that way and asked for the choice to be made everywhere.
  Until somebody picks a receiver, a tune into another band takes that band's (`src/auto-receiver.js`,
  `proofs/Waveglass/AutoReceiver.lean`); *Auto* beside the receivers, or the key 0, gives it back.
- **A shared radio:** the receiver is the radio's, so it changes for every listener, as the frequency does, and only by a
  tune of somebody who may tune. Looking at a radio changes nothing.
- **What an old link meant cannot be known.** The page used to write `m` into every link. A link with `m`, `de`, `hb` and
  `st` together was written by it, so its receiver gives way to the band's; `hand=1` marks a pick by hand since. A shorter
  link such as `?f=98&m=nfm` was written by somebody and still means what it says.
- **What cannot be heard is not played.** A place of the plan with nothing to listen to has the profile that only looks,
  not NFM. The spectrum and the panels stay; *Listen anyway* is a pick by hand.
- **A wide channel is a channel over its whole width.** T-DAB had the step of a voice channel, so 204.6 MHz missed
  block 9B and led to wireless microphones in WFM. Where the plan states no spacing, it is read from the numbered channels.
- Twenty bands of the frequency plan lost a devices panel that no decoder could fill. It comes back by itself with
  the first protocol sent there.
- **The server answers too** (`/api/module`, `/api/modules`, the tool `module`; `native/server/modules.rs`). The
  modules are one file made by the page's code, `server/modules.json`. Two sets of cases hold the two choices
  together: the proven rank, and the page's answers at and beside every edge.

A kept script that does not run is listed in the editor with its reason. The first version left it out in silence, and
one labelled `constructor`, a name every object has, kept the page from starting. A review of the pull request found both.

## Not taken

- **A directory `modules/`.** It would be a second name for the same files, and would move them under every open branch.
- **A key `decode` in the script.** The receiver of bursts picks its records by frequency, so the key would say
  something that changes nothing.

## Next

Panels composed in Rhai, a parser for each reading, and actions.
