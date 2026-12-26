# Waveglass — Council, Round 2 · Codex

**Rewrite the internals radically. Ship the replacement incrementally.** The product should have one radio engine, one observation model and one set of policies. A scanner is a composition of the same machinery that powers the existing receiver.

## A. Verdict on the others

### Claude

**Adopt the passive ledger.** Every valid observation contributes evidence, including ordinary listening. This makes the scanner useful before implementing a single additional retune. His distinction between measured, allocated, inferred and decoded identity should become part of the type system.

**Reject the unconditional 191-second worst-case revisit.** `920 × 145 ms / 0.7 = 190.6 s` estimates traversal time under fixed-duration slots. A frequency inside a masked DC region may require the following shifted traversal. Variable dwell, device stalls and listener preemption invalidate a wall-clock guarantee. Prove a conditional slot bound and report measured coverage separately.

### Gemini

**Adopt separate acquisition backends for streaming and firmware sweep.** A firmware survey produces spectral evidence without necessarily providing continuous IQ suitable for listening or decoding. The engine must express that distinction.

**Reject the claimed 25 ms RTL settling time.** At 2.4 MS/s with two bytes per complex sample, a 16 KiB buffer represents 3.41 ms, versus 54.61 ms for 256 KiB. Neither establishes total queued data, tuner settling or sample freshness. Measure frequency transitions on actual hardware.

### My correction

My 67.2-second HackRF estimate described one traversal. My offset strategy requires up to two traversals for DC coverage, or **134.4 seconds** under those assumptions. Furthermore, the 120 ms discard was measured on RTL. HackRF needs its own profile.

I also withdraw preview as the first deliverable. Claude's passive observation history provides greater immediate value.

## B. The composable core

Use four primitives.

1. **Source** produces timestamped IQ or spectral blocks.
2. **Stage** transforms, filters, branches or accumulates typed streams.
3. **Journal** stores evidence and supports replay and queries.
4. **Controller** reduces observations, time and user commands into proposed actions.

```rust
struct Block<T> {
    stamp: Stamp,
    profile: ProfileId,
    valid: Vec<HzRange>,
    data: T,
}

enum Capture {
    Iq(Block<IqBuffer>),
    Spectrum(Block<Psd>),
    Gap(Gap),
}

trait Source {
    fn request(&mut self, cmd: Command) -> Result<(), Error>;
    fn poll(&mut self) -> Poll<Result<Capture, Error>>;
}

trait Stage<I, O> {
    fn push(&mut self, input: I, emit: &mut dyn FnMut(O));
}

trait Journal {
    fn append(&mut self, event: &Event) -> Result<Cursor, Error>;
    fn query(&self, query: Query) -> Result<Page<Event>, Error>;
}

trait Controller {
    fn step(&mut self, event: &Event, now: Tick) -> Vec<Intent>;
}
```

`Stamp` carries receiver, tuning epoch, sequence and actual sample interval. Retuning or losing samples propagates a discontinuity through every stateful stage.

A Rust lease arbiter alone converts authorized intents into hardware commands.

### Compositions

Illustrative pipeline notation follows.

```text
observe = merge(iq → fft, firmware_psd)
        → measure → detect(rules) → associate → journal

band_scan = channels(band) + observations + clock
          → scan_policy(hold, skip, resume) → arbiter

wide_sweep = windows(plan) + coverage + clock
           → revisit_policy → arbiter

watch = observations → watch_rules → alert | record_intent

new = journal.query(period, baseline)
    → comparable_coverage → difference → rank

listen = iq → channelize → demodulate → audio → speaker
record = audio → wav_writer
```

433 MHz and ADS-B branch from appropriately channelized IQ. RDS branches from the FM multiplex before audio filtering. All decoders emit typed evidence into the same journal.

A visit with zero detections remains an observation. A gap contributes no observation. Coverage uses interval union, preventing overlapping FFT frames from inflating exposure.

**Rust owns mechanisms. Rhai owns policy.** Rhai defines bands, channels, detection thresholds, merging criteria, classification, watch predicates and sweep strategies. Compile numeric policies into validated Rust parameters. Run bounded scripts on candidates and scheduling events, never once per FFT bin. Scripts cannot access hardware directly.

### Define once

Extend the **existing in-flight Rust contract crate** with typed operation declarations.

```rust
#[operation(
    http = "POST /v1/scans",
    tool = "scan_start",
    cli = "scan start"
)]
struct StartScan {
    #[field(unit = "Hz", minimum = 1)]
    ranges: Vec<HzRange>,
    plan: PlanId,
    lease: LeaseMode,
}
```

Generate JSON Schema, OpenAPI, HTTP bindings, MCP and WebMCP descriptions, CLI parsers, localized form descriptors, validation metadata, examples and reference documentation. Every transport invokes the same handler. Generate forms from descriptors while retaining deliberately designed layouts.

## C. What gets deleted

Use a strangler migration with an uncompromising final architecture.

| Remove | Replacement and migration boundary |
|---|---|
| `gateway.py`, `mcp_server.py` | Adopt the underway Rust implementations and contract. Verify existing clients. |
| `sim.py`, `demo.js` | One seeded Rust IQ simulator, native and wasm, with deterministic scenarios and expected evidence. |
| `usb.js` processing | Shared wasm acquisition and DSP pipeline. Retain browser USB calls only. |
| `radio.py`, Python drivers | Rust radio worker and safe SoapySDR C API wrapper. Preserve existing streaming behaviour. |
| `devices.py`, `stations.py`, `stations.js` | Shared Rust decoders, station resolver and evidence reducer. |
| `web.py` | Rust HTTP/SSE host preserving `all`, `bridge` and `web` roles. |
| `activity.js`, `pan.js`, `scanner.js` | Rust observation reducer, viewport model and persistent scan controller. |
| Python tests, `.mjs` tooling and handwritten JS tests | Rust fixtures, integration tests, `cargo xtask`, existing Rust coverage gate and Rust-driven Playwright tests. |

Each replacement ships behind the existing interface. Compare recorded inputs, outputs and event sequences before switching ownership. Never run two controllers against one radio. Remove each legacy implementation and its corresponding tests once parity passes.

**One `Frame` constructor.** Server, simulator and WebUSB supply captures to the same Rust pipeline. Peak folding, occupancy and station naming each have exactly one implementation.

## D. Crates and reuse

| Crate | Responsibility | Target |
|---|---|---|
| `rf-core` | Units, blocks, stages, events, coverage | Both |
| `rf-dsp` | Existing kernels, channelization, demodulation, detection | Both |
| `rf-decode` | RDS, ADS-B, 433 MHz | Both |
| `rf-engine` | Tracking, planning, scheduling, leases, replay | Both |
| `rf-policy` | Bounded Rhai runtime and validated policies | Both |
| `rf-sim` | Seeded sources, scenarios, ground truth | Both |
| `rf-soapy`, `rf-hackrf` | Hardware adapters | Native |
| `waveglass-contract` | Existing public contract and generation | Both |
| `waveglass-server` | HTTP, SQLite, radio ownership | Native |
| `waveglass-ui` | View state, interaction reducers, rendering models | Wasm |
| `xtask` | Build, packaging, generation and gates | Native |

Reuse existing MCP, rendezvous, remote and gateway work directly.

Someone should be able to build a headless spectrum logger, aircraft receiver or simulated-radio teaching application without depending on Waveglass.

**Enforce DRY mechanically.**

- Reject dependencies from reusable `rf-*` crates into Waveglass.
- Replay identical fixtures through native and wasm. Compare events exactly and numerical DSP outputs within specified tolerances.
- Fail CI on generated-contract drift or duplicate public operation definitions.
- Require 100% line coverage, bounded benchmarks and applicable Lean proofs from the first slice. Prove mask coverage, observation accounting and lease safety.

## E. UI composition

One shared state drives every scale.

```rust
struct Viewport {
    frequency: HzRange,
    time: TimeRange,
    resolution: Resolution,
    selection: Option<EmissionId>,
    layers: Layers,
}
```

Five components suffice.

| Component | Purpose |
|---|---|
| `FrequencyAxis` | Pan, zoom, channel raster, allocations |
| `SpectrumLayer` | Live, maximum, baseline and difference |
| `CoverageLayer` | Observation age, gaps, unreliable regions |
| `TimeLayer` | Waterfall and historical activity |
| `Inspector` | Evidence, emissions, listening and actions |

The 6 GHz overview, FM band and single channel differ only in viewport, resolution and enabled layers. A multiresolution pyramid preserves maxima and coverage separately. Zooming never retunes hardware. **Listen** explicitly requests the receiver.

Rust/wasm owns navigation, selection, aggregation, keyboard commands, URL state and chart data. JavaScript is limited to DOM bindings, ECharts calls, AudioWorklet buffer delivery and WebUSB operations. No handwritten RF arithmetic, policy, application state or transport-specific frame builders.

Target under **500 handwritten JS lines**, verified by dependency and source audits. Preserve Flowbite, mobile layouts, accessible tables, keyboard equivalents and WCAG 2.2 AA.

## F. Decision

### Six shipping slices

1. **Passive history.** Add a Rust observation reducer to today's received frames. Show first/last seen and hit counts. Report dwell only where actual sample timing exists. No retuning.
2. **Contract and tooling.** Integrate underway Rust branches, generate interfaces and migrate build, test and coverage machinery to Rust.
3. **Shared receiver.** Port simulator, WebUSB processing, frame construction, station resolution and decoders. Establish native/wasm parity.
4. **Native radio.** Replace Python acquisition and HTTP hosting. Measure settling. Complete Python removal, including helpers and tests.
5. **Persistent scanner.** Ship Rhai band scans, wide sweeps, watches, historical differences, leases and unified zoom through every interface.
6. **Performance.** Add multi-radio scheduling and native HackRF firmware surveys. Validate sensitivity, revisit distributions and listener isolation.

### Three votes

| Question | Vote |
|---|---|
| Should every receiver, including demo and WebUSB, execute the same Rust observation pipeline? | **Yes** |
| Should user-editable detection, classification, watch and scheduling policy live in Rhai? | **Yes** |
| Should any permanent Python, handwritten JavaScript domain logic or separately maintained API schema survive? | **No** |

**The architectural acceptance test:** adding a new Rhai-defined band and watch rule should require zero changes to Rust, JavaScript, HTTP, MCP, CLI or UI code. The same definition must work on recorded samples, simulation, WebUSB and a remote physical radio.