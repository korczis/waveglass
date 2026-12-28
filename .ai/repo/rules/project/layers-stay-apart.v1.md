---
id: project.layers-stay-apart
version: 1
kind: rule
title: The radio, the web and the bridges between them import only what their layer may
description: native/ is layers with one contract between them (ADR 0005); native/server/tests/layers.rs reads the crates' manifests and the modules' words and refuses one that reaches up or sideways.
statement: Keep a radio (native/radio, native/) free of HTTP and sockets, and every module of native/server free of the radio and the DSP but those that hold one (HOLDS in native/server/tests/layers.rs) - the gateway, discovery, the front and the remote side reach a radio over its HTTP API alone; add a dependency to native/radio or native/ only with its place in that test.
status: active
class: blocking
depends_on: [project.new-code-tested@1]
tags: [server, architecture, contract, testing]
---

# Rationale

The owner's order of 2026-12-24 separates the radio from the web and the web from the page
(ADR 0005). The separation is worth something only while it holds: a gateway that reaches into the
radio works on one machine and fails between two, and one convenient `use` is enough.

# Required behaviour

- `native/radio` and the DSP name no HTTP client, socket or runtime for them, and their manifests list exactly
  the crates the test names.
- A module of `native/server`, in whichever folder below it, that is not in `HOLDS` names neither `waveglass_radio` nor `waveglass_dsp`.
- `waveglass web` runs with no radio and no SoapySDR on the machine: `native/server/tests/web.rs` starts it so.

# Failure behaviour

The crate's tests fail and name the reach (`gateway.rs reaches waveglass_radio`). CI's deploy needs the job that
runs it.

# Verification

```sh
cargo test --manifest-path native/server/Cargo.toml --test layers
```
