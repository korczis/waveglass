---
schema: adr/v1
id: adr-0030
kind: adr
title: A device protocol and its panel are folders the server reads when a radio starts
status: accepted
date: 2026-12-27
tags:
  - devices
  - protocols
  - panels
  - extensibility
  - rhai
provenance:
  origin: authored
---

# ADR 0030: protocols are read while it runs

- Input: the requirement of 2026-12-27: a new device or panel is added without a build, protocols are not baked in, and
  they keep a hierarchy with a folder for each protocol, documented and enforced.
- Builds on ADR 0009 (a protocol is a record), ADR 0015 (drivers of one's own), ADR 0020 (a reading is weighed).

## Context

The records were Rhai already, but the server carried them inside its binary (`include_str!`), and the page showed
every device by one fixed list. A new thermometer needed a build, and a wind vane looked like a doorbell.

## Decision

**One protocol is one folder, and where it stands says what it is.**

| File | What it is |
|---|---|
| `<state>/protocols/<category>/<id>/protocol.rhai` | the record |
| `<state>/protocols/<category>/<id>/panel.rhai` | what the page draws of it; left out, `protocols/base/panel/<category>.rhai` |
| `<state>/protocols/kinds.json` | quantities that `server/kinds.json` does not name |

`native/server/protocols.rs` reads them for the radio, for `/api/protocols` and for `waveglass protocol`. A change
counts from the radio's next start, as a driver's does.

**A panel is a list of parts**, `value`, `gauge`, `trend`, `lamp` and `compass`, each of one field
(`native/rhai/panel.rs`). `src/device-panel.js` draws them. What a panel does not show is listed under it, so a panel
hides nothing.

**One set of rules.** `native/rhai/record.rs` says what a record must be. The build and the server both ask it.

**Rules**

- **One's own mistake stops no radio.** A folder that does not hold is left out, and `waveglass protocol check`, the
  server's log and `left_out` of `/api/protocols` say why.
- **A shipped protocol is not replaced**, and no name is taken twice (`proofs/Waveglass/Protocols.lean`).
- **A frame another record reads too** is refused until the new record names the other in `rivals`. The burst is then
  ambiguous where nothing decides, as between shipped records.
- **Nothing is installed over the network.** The folder is the operator's, on the server's own disk.

**What nobody reads is said, and no more.** A burst without a record is listed by its shape, with the protocols it
looks like. A guess never makes a device, and no bit of the frame leaves `native/devices.rs`.

**No protocol is taken for another.** `scripts/confusion.mjs` holds every record against recordings of real devices, and
one wrong name fails it. The recordings have no licence, so it runs where they are, and elsewhere it says it was skipped.
Measured on 2026-12-28 at commit b10ed32d of rtl_433_tests: no recording is named as another device, once the six in
`protocols/sources/models.json` that hold a second reading are set aside. 359 of the 463 recordings of our devices are
read as published, one (a Prologue) is read with other values, 40 stay open and 63 are not read
(`protocols/captures.json`). The fields were found in the same recordings, so that is a fit, not an independent test.

## Consequences

- A protocol is added or repaired without a build. A new kind of check still needs one, because the checks are Rust.
- A receiver that reads nothing shows what it hears, so it no longer looks broken.
- Two records that share a frame leave the burst open or unread until a check or a value tells them apart. The
  Auriol HG02832 and the GT-WT-03 are such a pair, so the HG02832 has no record until its remainder can be asked.

## What stays open

- The shipped records still stand flat in `protocols/<id>.rhai`. They move into the same folders once the library
  of decoders (#113) is on the trunk.
- A protocol written in Rust and loaded as a library is not built. A library runs with every right the server
  has, unlike a script, so the owner settles first who may put one there.
- A browser that drives a radio itself, or simulates one, reads the shipped protocols only.
- Which record is tried or shown first is not learned from recordings yet.
