# Round 2: Claude

## A. Verdict

**Codex.** Adopt: *an unobserved interval cannot terminate an emission*, with immutable detections kept apart from associated emissions. That beats my "gone needs enough looks". Its arithmetic holds (1,162 x 0.14 s = 162.7 s; 480 x 0.14 s = 67.2 s). Wrong: its day-one slice, a survey preview "with no receiver movement", finds nothing. It is not useful alone.

**Gemini.** Adopt: seam-invariant clustering as a theorem, and the baseline difference. Its sweep times hold too. Wrong: the false alarm budget. It wants 1e-5 per bin and under one false anomaly an hour. A firmware pass at 4096 points has 6 GHz / 4.88 kHz = 1.23 million bins: 12 false hits a pass, tens of thousands an hour, unless an unstated confirmation removes them. "+8 dB is about 1e-5" is also wrong for 8 averages: ideal noise needs 5.1 dB over the mean. Firmware sweep yields only 2 averages, which needs 8.5 dB. Unproven: the 25 ms flush, stated as fact. Nor is full coverage "mock theater": a fake C library covers the FFI.

**Myself.**

- Shifting the plan by 300 kHz with 25 kHz overlap uncovers one end; it needs an extra window.
- `3/k` assumes independent looks. Looks 30 ms apart are not, so the ledger must count separated visits.
- My "ride" would have been a viewer that never leaves, keeping the radio from its idle release. It must tee streams somebody else opened.

## B. The composable core

Five primitives. The core has no I/O, threads or clock, because native code pulls samples while a browser is handed them.

```rust
/// Samples and the tuning they were really taken at. `epoch` changes on every retune.
pub struct Block<'a> { pub iq: &'a [C32], pub at: Micros, pub tuning: Tuning,
                       pub epoch: u32, pub clipped: u32 }

/// Anything that turns a stream into another. A new epoch resets it, in one place.
pub trait Stage { type In: ?Sized; type Out;
  fn push(&mut self, at: &At, x: &Self::In, out: &mut Vec<Self::Out>);
  fn reset(&mut self, at: &At); }

/// All that was ever observed. Append-only.
pub enum Fact { Look(Look), Hit(Hit), Name(Name), Reading(Reading), Tuned(Tuned), Clip(ClipRef) }

/// What is believed: a pure fold over facts.
pub trait View: Default { fn apply(&mut self, f: &Fact); fn merge(&mut self, other: &Self); }

/// Where to look next. A person's dial is a plan too.
pub trait Plan { fn next(&mut self, now: Micros, seen: &Views) -> Option<Step>; }
pub struct Step { pub tuning: Tuning, pub dwell: Micros, pub why: Why }
```

`Tuning` travels with the block, so firmware sweep is only a source whose blocks change tuning. `epoch` replaces the hand-kept keys in `radio.py` that stop a station's name surviving a retune.

**Today's receiver:**

```rust
let plan  = Hold::at(dial);
let hear  = Channel::new(listen).then(Demod::wfm()).tee(Pcm::to(listeners));
let see   = Spectrum::fft(4096).then(Detect::os_cfar());
```

**Band scan** (all of `scanner.js`):

```rust
let plan = person.or(Follow::active(band).hang(2500.ms()).or(windows(band).cycle()));
```

**Wide sweep and "what is new":**

```rust
let plan = person.or(interleave(7, windows(24.mhz()..1766.mhz()).cycle(), 3, Revisit::new()));
let new  = store.view::<Emissions>().since(cursor);   // a query, not another engine
```

`person.or(...)` is the lease: while somebody listens, the scan gets no steps. The recorder is a `Stage` over PCM; RDS, 433 MHz and ADS-B decoders are stages that emit `Name` or `Reading`; a watch list is a `Revisit` plus a Rhai rule. Rhai returns plans and labels as data and runs per change, never per bin or hop.

**Defined once: the Rust operation.**

```rust
op! { /// Emissions heard in a range, newest change first.
  emissions(EmissionQuery) -> Page<Emission>, effect: Reads }
```

Types plus doc comments are the source of truth. Generated: JSON Schema, OpenAPI, the MCP and WebMCP tool lists, HTTP routes, CLI flags, the UI form, reference docs and translation keys. Today's hand-kept `openapi.json`, `mcp.json` and `*.schema.json` become build output. The ported `contract.rs` stays, checking remote input against generated schemas. Bands, protocols and rules have their source in Rhai.

## C. What is deleted

**A strangler outside, a rewrite inside.** The HTTP contract, `frame/1` and the separate bridge and web roles are a tested seam: a Rust process can replace a Python one unseen. Inside a process there is no mixture and no Python binding. A rewrite branch would leave 8,400 new lines unmerged and the live radio unfixed.

|Step|Dies|Still ships because|
|---|---|---|
|0|`mcp_server.py`, `rendezvous.py`, `remote.py` (open branches)|already written; land them first|
|1|`web.py`, `gateway.py`, `discovery.py`|Rust web role over the unchanged Python bridge|
|2|`radio.py`, `drivers.py`, `dsp.py`, `agdsp.py`, `fm.py`, `sim.py`, `stations.py`, `devices.py`, `contract.py`, every Python test, the ctypes ABI|same HTTP; frames compared on recorded IQ|
|3|`scanner.js`, scan part of `tuner.js`|page calls the server's scan|
|4|`demo.js` synthesis, spectrum and peaks in `usb.js`, `activity.js`, `stations.js`, `pan.js`|same engine as wasm|
|5|build and gate `.mjs`|become `cargo xtask`; Playwright specs stay JS|

Rules: a step deletes what it replaces in the same pull request. For step 2, old and new must agree on recorded IQ within 0.1 dB and in every peak, name and reading, or the difference is written down as a fixed defect. Within step 2 the simulator goes first: later tests stand on it.

**JavaScript that stays:** DOM and Flowbite wiring, canvas and ECharts calls, WebUSB transfers, WebRTC, and the AudioWorklet shell. `cushion.js` stays until wasm in the worklet measures no worse. The rule is not a line count: **JS may draw a decision, never make one.** Page lines get a shrink-only ceiling, starting at today's 6,101.

## D. Crates and reuse

|Crate|Holds|Targets|
|---|---|---|
|`spectrum-core`|primitives, plans, detection, ledger, emissions, axis arithmetic|native, wasm|
|`waveglass-dsp` (exists)|stages over algoglyph: spectrum, demodulators, devices; simulator|native, wasm|
|`waveglass-rhai` (exists)|bands, protocols, rules, plans|native, wasm|
|`radio-source`|SoapySDR C API, driver records, later libhackrf|native|
|`waveglass` (exists)|operations, HTTP, MCP, CLI, store, remote, rendezvous|native|
|`waveglass-page`|thin wasm bindings|wasm|

Split further only when a second user exists. `spectrum-core` is useful to others: IQ or a power spectrum in, emissions with evidence out. `radio-source` is a plain Rust receiver library.

**What keeps it DRY, as gates:**

1. One set of recorded inputs runs native and wasm: identical decisions, levels within 0.01 dB.
2. `spectrum-core` fails to build with network, clock, thread or file dependencies.
3. Every operation appears in every projection, all generated; `--check` refuses a stale or hand-written one.
4. Only the core may construct a `Frame`, `Hit` or `Emission`. A source check refuses `frame/1` literals elsewhere, so the triple definition cannot return.

The Lean theorems attach here: plans cover their range, including shifted passes; `merge` is order-free and loses no visit; clustering ignores seams; `person.or(scan)` never yields a scan step while a person holds.

## E. UI composition

One `Axis` (Hz to pixels, zoom, pan, URL state) and lanes that share it.

- **`Axis`**: the only place holding range and gestures.
- **`Lane`**: `draw(axis, tiles)`. Level, waterfall, coverage fog, band plan and emission markers are five painters, not five panels.
- **`EmissionList`**: rows filtered to the axis range; it is also the accessible equivalent of the lanes.
- **`EmissionCard`**: evidence, history, listen.
- **`Player`**: listen, hold, skip; always visible.
- **`OpForm`**: any operation's form, from its schema.

Every lane asks the same question: `survey(from, to, points)`. At 6 GHz across 1,000 px, a pixel is 6 MHz and is answered from ledger rollups. In a band it is about 20 kHz, near one 25 kHz cell. Inside the tuned window it is answered from live bins (586 Hz on the RTL-SDR). The *data source* changes with zoom, never the component. A pixel carries maximum, visits and age, so fog appears at any level. Zooming never retunes; "Look here live" does.

Existing station, channel and device panels become filters on `EmissionList` and variants of `EmissionCard`.

## F. Decide

1. **Ledger over what is already received.** Land the open branches; the web role becomes Rust; it tees frames viewers already receive into `Look` and `Hit`, and serves emissions as "seen in n of m visits" to UI, HTTP and MCP. No retuning, no radio code touched. Limit stated: it sees 1,024-bin display frames.
2. **Python ends.** Simulator, SoapySDR source and radio worker in Rust, on native bins; settling measured per driver.
3. **Server plans.** Band scan and wide sweep under the person-first lease; history survives a restart.
4. **One page engine.** Wasm core for demo and USB; `Axis` and lanes; Survey view.
5. **Meaning.** Changes since a cursor, baseline, second look for artefacts, Rhai identity and watch rules.
6. **More radios.** Scout and listener, then firmware sweep; scripts to `xtask`.

Three questions not to split:

1. **Does one Rust engine make every decision (peak, emission, name, occupancy), with page, gateway and MCP only displaying it? YES.** Any exception recreates today's triplicate.
2. **Does every step land on the trunk and delete what it replaces in the same pull request, instead of a rewrite branch? YES.**
3. **Does HackRF firmware sweep wait until the retuning sweep, ledger and lease work on every radio? YES.** It serves one radio, needs a second driver path and has 2 averages a look. A fast source in front of an unproven detector produces false emissions faster.
