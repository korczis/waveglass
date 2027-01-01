---
schema: adr/v1
id: adr-0012
kind: adr
title: The server moves to one Rust program, a part at a time, and the MCP server is the first
status: accepted
date: 2026-12-25
tags:
  - architecture
  - rust
  - agents
provenance:
  origin: authored
---

# ADR 0012: the server in Rust

- Amended by ADR 0026 in item 3: receive profiles are data, installed while the program runs.
- Amended by ADR 0030 in item 3: device protocols of one's own are read from a folder when a radio starts.

## Context

- Inputs: the requirement of 2026-12-25: no Python, and Rust, Rhai and wasm wherever that is possible, each with tests,
  benchmarks and proofs in Lean, held by a gate; rule `project.no-new-python`; issue #51; the layers of
  ADR 0005.

## Decision

1. `native/server` is one crate and one program, `waveglass`. Each part of the server becomes a
   subcommand and a module of it: `waveglass mcp` first, then `waveglass rendezvous`; the web server, the bridge
   and the remote side later.
2. The MCP server goes first, although the issue lists it last. It speaks to the radio only through the
   HTTP API, so it is replaced without touching a layer that others stand on.
3. What the program answers from files (the tools, the bands, the plates, the entities) is built into it.
   It is one file to copy, and it cannot be of another version than its data.
4. The FFT is algoglyph's, from the revision `native/Cargo.toml` pins.
5. A ported part keeps its contract: its tests start the program and speak to it as a client does, first
   against the Python simulator and later against whatever replaces that. A fake radio gives the answers
   a healthy one never gives.
6. The coverage gate judges Rust as it judges the rest: a changed line of `native/` that no test ran is
   refused (`scripts/rust-coverage.sh`, cargo llvm-cov).
7. The tool `devices` watches the band before it answers. The radio hears devices only while someone
   watches, so a single question always met an empty table; the port's test found it.

8. The rendezvous is the second, on the HTTP server the gate brought (ADR 0013). With it comes the check of a
   record against its JSON Schema (`native/rhai/contract.rs`), which every later layer needs. It keeps the
   contract with two differences: a radio's secret is judged before its body is read, and a body sent in
   chunks is taken. Beside the radio it runs from the one program that is also the uplink.

9. **Done on 2026-12-26: no Python is left.** The last to go were the web server, the bridge and the shared radio
   (`server/*.py`), their tests and the measuring of coverage. What the one process with its three roles did is
   three commands: `waveglass serve` for the radios of a machine (ADR 0015), `waveglass bridge` for one radio, with a
   page or without, and `waveglass web` for bridges elsewhere. `waveglass bridge` reads the variables the old
   service read, so a unit changes one line.
10. Options and their variables are declared once, with clap: `--help` of each command is the list. A secret is a
    variable and never an option, because every user of a machine can read a running program's options.
11. A text that tells a reader to open a file or run a command that is not there is refused
    (`scripts/markdown.mjs`, `markdown.named`). A guide named `server/waveglass.py` by hand, and nothing would have
    noticed when it was gone.

What items 1 and 5 call later is done with item 9: every part named there is a command of the one program, and the
tests run against the simulator in Rust (`native/sim.rs`).

## Alternatives rejected

- **All layers in one change:** 3,400 lines with no step to go back to.
- **An async HTTP client and server:** this program makes one request at a time.

## Consequences

An agent's configuration changes from `python3 server/mcp_server.py` to `server/native/waveglass mcp`.
A radio host needs SoapySDR and one file, and no NumPy, SciPy or aiortc. What has a property worth a proof has one
in `proofs/`: who may tune (`proofs/Waveglass/Web.lean`), the gateway's questions, the beacons' table, the queues.
