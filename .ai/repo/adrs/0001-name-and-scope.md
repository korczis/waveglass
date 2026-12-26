---
schema: adr/v1
id: adr-0001
kind: adr
title: The name waveglass, and what v1 is
status: accepted
date: 2026-12-13
tags:
  - scope
provenance:
  origin: authored
---

# ADR 0001: the name `waveglass`, and what v1 is

## Context

A working prototype (live spectrum, waterfall, tuning, a 13-step browser test against real
hardware) is to become a public project. The owner asked:

> Q (Claude, 2026-12-13 ~20:55 CET, session 50d31860-2f33-477b-93ad-3c6d4de26735): "Jak se má
> jmenovat veřejný GitHub repozitář (korczis/<jméno>) pro webový spektrální analyzátor SDR s
> HackRF?" Options: `sdr-web`, `spectrum-glass`, `hackrf-web`.
>
> A (owner): "all of above + extra mile, but discuss with other nodes/peers/ais/llms/etc]"

> Q: "Kde mám buildovat a testovat?" A (owner): chose the recommended option, the private
> build host that carries the radio (its name is a private word and is kept out of this public
> record; the verbatim answer is kept privately). The owner's workstation is below its disk floor.

> Q: "Jak napojit na algoglyph?" A (owner): "Nová plate + MCP (Recommended)".

The owner then added: FM radio in the browser, combine with oscilla, integrated deploy,
Majordomus supervision, a public repository with a beautiful README.

## Consultation

Two independent reviewers answered the same brief ([`docs/consensus/2026-12-13/`](../../../docs/consensus/2026-12-13/)):

| Question | codex | deepseek |
|---|---|---|
| Name | `sdr-web` (descriptive, not tied to HackRF) | `waveglass` (distinctive; `sdr-web` unsearchable, `spectrum-glass` promises a viewer only) |
| FM | demodulate on the server, one shared PCM stream | same, with clock-drift control, mono first |
| Waterfall | one raster image inside ECharts | pixels in a canvas, ECharts keeps axes |
| Simulator | one scenario format, Python and JS, golden vectors | same; test each against vectors, never against each other |
| MCP/OpenAPI | read-only status and snapshot, guarded tune | one schema served twice; tokens, rate limits, no TX path |

Measured on GitHub (2026-12-13): 186 repositories carry `sdr-web` in their name, 8 carry
`waveglass` (the largest has 6 stars), none `spectrum-glass`.

## Decision

- The name is **`waveglass`**: a pane you look through at radio waves, and listen through. The
  vote was split one to one; the tie went to the name that still fits once the project receives
  FM audio, and that can be found.
- v1 scope: spectrum, waterfall, peaks, tuning, mono wideband FM in the browser, a seeded
  simulator shared by CI and the public demo, an OpenAPI description and an MCP server from one
  schema, an honesty label on every view. Not in v1: stereo, RDS, recording, several devices.
- Receive only. No code path transmits. (Amended by ADR 0016 on 2026-12-26: the radio is bidirectional.)
- The public tree carries no host name, device serial or real capture; the public demo and CI
  run on the simulator.

## Consequences

- The scope of v1 has been passed since: stereo, RDS and recording arrived with the receiver of
  ADR 0002, and each has its record in `.ai/repo/features/`. Several devices at once have not.
- Receive only held until 2026-12-26. ADR 0016 makes the radio bidirectional.
- The leak scan (`scripts/leak-scan.sh`) runs in CI and refuses a host name or an address in the
  public tree.

## Since

- Superseded on 2026-12-26: the simulator is not written twice. One in Rust (`native/sim.rs`) serves the server
  and the tests, and algoglyph's transmitter puts the same stations of `sim/stations.json` on the air in the page.
- Several devices at once came with ADR 0015.
- The leak scan in CI refuses private addresses, MAC addresses, a HackRF's serial number and e-mail addresses.
  Host names are refused only where the owner's private list (`WAVEGLASS_DENYLIST`) is present, before a push.
