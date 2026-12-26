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

- Inputs: the owner's order of 2026-12-25 ("nenavidim python, chci vsude kde to je mozne rhai/rust/wasm +
  full test bench lean coverage, enforced, always"); rule `project.no-new-python`; issue #51; the layers of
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
   record against its JSON Schema (`native/server/contract.rs`), which every later layer needs. It keeps the
   contract with two differences: a radio's secret is judged before its body is read, and a body sent in
   chunks is taken. At home it runs from the one program that is also the uplink.

## Alternatives rejected

- **All layers in one change:** 3,400 lines with no step to go back to.
- **An async HTTP client and server:** this program makes one request at a time.

## Consequences

An agent's configuration changes from `python3 server/mcp_server.py` to `server/native/waveglass mcp`.
Nothing here has a property worth a Lean proof: the parts are parsing and forwarding, and the bounds of the
rendezvous are comparisons under one lock, which its tests reach. The gateway's table
and its bounds (ADR 0005) will.
