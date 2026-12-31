---
schema: adr/v1
id: adr-0015
kind: adr
title: One server runs many radios, each a process of its own, and remembers them
status: proposed
date: 2026-12-25
tags:
  - architecture
  - rust
  - rhai
  - streams
  - security
provenance:
  origin: authored
---

# ADR 0015: one server, many radios

- Inputs: the owner's orders of 2026-12-25, verbatim in
  [owner.md](../../../docs/consensus/2026-12-25-many-radios/owner.md), and two rounds of review beside it.

## Context

One process owns one radio. A second radio on the same machine is a second server with its own port and page.
Radios are chosen by command-line arguments, so adding one means a shell on the machine, and a tuning is
gone with the process.

## Decision

- **The Rust server owns the page, the API and the settings; each radio is a process.** The worker is any
  program that keeps this contract: HTTP on a loopback port of the system's choice, announced as one line of
  JSON; a secret for each start on every route; the driver's record handed over as a file; an end when its
  stdin ends. Today's Python radio is the first such worker, and porting it later changes nothing else.
- **Two states.** The process is off, starting, up or failed; the device is idle, streaming, missing, busy or
  ambiguous. One thread owns a radio, a generation number marks each start, and a device is claimed before a
  start and released after the process is gone. Backoff doubles from 1 s to 60 s while the radio is switched on.
- **A driver is a pure Rhai script; a radio is data.** A driver returns its record and match rules as data, and
  may stand on another (`base("rtlsdr")`). It has no hooks and names no command. The radios are JSON that only
  the server writes: whole or not at all, with a revision for each radio, and never over a file it cannot read.
- **A device is named by driver, serial and USB port.** A serial nobody else has is enough. Equal serials need
  the port. Otherwise the radio says `ambiguous` and opens nothing.
- **Writes are guarded before there is a second radio.** JSON only, Origin and Host checked. Managing needs the
  admin key in a header; the server keeps its hash. Loopback is never an administrator: the remote-access
  program calls from there. A switch that puts voltage on an antenna is guarded and needs the key too.
- **One upstream stream for each radio and kind, whatever the number of readers.** A slow reader loses its oldest
  items and is told how many; one that never reads is let go; nobody holds up the radio. SSE stays as it is.
  A WebSocket carries several subscriptions, told apart from its first version by an id, a sequence number and
  a sample time. MCP gets bounded `watch` tools that answer with a digest and the stream's address.
- **The configuration has a page of its own.** A change is a draft until it is saved; live tuning never touches the
  draft. Two operators at one radio see both versions. An export carries no secret, and an import is shown
  before it is applied, starts new radios switched off and never switches an antenna's voltage on.
- **Remote access keeps one radio.** It gets an address that is one radio and offers no management, before a
  second radio can be added.

## Alternatives rejected

- **A thread for each radio in the Python server:** the owner chose processes. Threads share one interpreter's
  lock, and one broken driver takes every radio with it.
- **A Unix socket or stdio to the worker:** the gateway speaks HTTP already, and the secret does what the
  socket's permissions would.
- **Hooks in drivers (`on_start`, `on_found`):** a downloaded script could put voltage on an antenna.
- **Bus and device numbers as the name of a device:** they change with every replug.
- **Audio or IQ over MCP:** a model cannot listen; a program takes the address.
- **Combining several dongles coherently:** they share no clock.

## Consequences

- The Python web role was ported on 2026-12-26 as `waveglass web` and `waveglass bridge`, over the same API; no Python is left.
- Two processes and one more hop for each radio: `native/server` measures what the hop costs.
- The reviewers were few. Codex was at its limit, and Gemini and GitLab Duo refuse this account.

## Order of delivery

1. Guarded writes, the radios' file, the hubs, the supervisor, the front: two radios in the selector, managed by
   API and command line.
2. The configuration page, found devices, import and export.
3. Drivers in Rhai, `waveglass driver check`, a folder for one's own, three examples. The shipped records stay
   JSON, which a script stands on by name, so the page, the guides and the Python worker read them as before. A
   script may not drop the mark of a switch that powers the antenna (`proofs/Waveglass/Drivers.lean`).
4. WebSocket and MCP over HTTP. An agent's radio is named in the address (`/mcp?bridge=<id>`), so the tools
   stay those of `waveglass mcp` and of the page; the agent uses its own token and gains nothing from the server.
5. In algoglyph, what compares receivers honestly: the oscillator's offset from a known carrier, and noise floor
   and gain between two radios.

## What is built, on 2026-12-30

Read against the code. The decision stays proposed. The owner decided two of its points by name: a process for each
radio, and managing with the admin key alone. His clearance of 2026-12-29, "vsichni mate moji max clearance pro vse",
is a general one and names no decision, and three points are not built as they are written here.

| Point | Built | Not built |
|-------|-------|-----------|
| The server owns the page, the API and the settings; each radio is a process | `native/server/supervisor.rs`, `native/server/front.rs` | |
| Two states | the process: off, starting, up or failed; one thread for each radio, a count of its starts, a claim on its device, a pause from 1 s to 60 s | the names of the device's states: they are `unknown`, `idle`, `streaming`, `failing` and `taken`; a missing device and a busy one are both `failing`, and the error says which |
| A driver is a Rhai script, a radio is data | `native/server/drivers.rs`, `native/server/registry.rs` | |
| A device is named by driver, serial and USB port | driver and serial number (`Claims` in `native/server/supervisor.rs`); of two radios that may mean one device the second does not start and says which one has it | the USB port: two devices with one serial number, or with none, cannot work at once, and no radio says `ambiguous` |
| Writes are guarded | `native/server/front.rs`; the server keeps the key as its SHA-256 (`native/server/http.rs`) | |
| One upstream stream for each radio and kind | `native/server/hub.rs`, `native/server/ws.rs`, the tool `watch` | |
| The configuration has a page of its own | `src/setup.js` | |
| Remote access keeps one radio | an address that is one radio and manages nothing (`native/server/front.rs`) | |
| Order of delivery | steps 1 to 4 | step 5, the comparison of two receivers |

## Since

- Superseded on 2026-12-26: the worker is Rust (`waveglass worker`, ADR 0017) and keeps the same contract. No part
  of the server is Python.
