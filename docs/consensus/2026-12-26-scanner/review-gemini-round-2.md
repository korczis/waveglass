# Round 2: Gemini

## A. Verdict on the others (and myself)

### Claude
- **Adopt:** The **`ride | idle | own` lease model**, the **identity ladder** (`measured → allocated → shaped → decoded`), the **`3/k` silence upper bound**, and the **per-gain wideband floor** (solving DVB-T masking). `ride` turns every live listening session into free coverage with zero retunes.
- **Wrong / unproven:**
  1. **OS-CFAR threshold math:** Claude computes `+4.85 dB` for $P_{FA}=10^{-7}$ from $\chi^2_{28}$ around the *true* noise mean, then applies it to the **30th percentile** of `±150 kHz`. For $\chi^2_{28}$, the 30th percentile sits at `0.858×` mean (`−0.67 dB`), so `+4.85 dB` above it is only `+4.18 dB` above true mean—raising $P_{FA}$ by ~20× (~6 false bins/sweep before estimator variance). Worse, in dense FM (stations every 200–400 kHz), `±150 kHz` can be >70% signal, dragging even the 30th percentile onto skirts.
  2. **Unproven 10 ms settle & over-claimed LO-shift check:** RTL-SDR R820T PLL + USB endpoint flush typically floors at 20–40 ms, not 10 ms (invalidating the 100% 1 s burst catch claim). Shifting $f_{LO}$ by 300 kHz catches zero-IF IQ images and DC leakage, **not** LNA overload/IP2/IP3 or crystal harmonics (which require a gain-step check).

### Codex
- **Adopt:** **`POST /v1/scans/preview`** (dry-run returning exact windows, ETA, coverage limits, and affected listeners before touching the dial), separating immutable `Visit`/`Detection` from associated `Emission`, and **Lean proofs #2 & #3** (interval-union time accounting; lease safety).
- **Wrong / unproven:**
  1. **Storage model breaks under firmware sweep:** Codex budgets `256 B` metadata + `1024 B` bins per `Visit` in SQLite (`790 MB/day` at 7.14 windows/s), then adds 8 GHz/s HackRF firmware sweep (~600 hops/s = 84× faster) in Slice 6—exploding writes to **~66 GB/day** without in-memory rollup.
  2. **Wasteful RTL step & weak Slice 1:** Pitch `S = 0.625 × fs` (`1.5 MHz` on RTL) wastes 26% throughput (`1162` windows = `163 s` vs `~920` windows = `133 s`) with zero narrowband benefit. And a preview-only Slice 1 finds zero signals; Claude's `ride` ledger delivers real detections on day one.

### Self-correction (Gemini Round 1)
1. **Drop `Priority Glimpse`:** Periodic 180 ms audio dropouts are a UX defect. Adopt strict `ride | idle | own` leases.
2. **Fix my OS-CFAR & bin grid:** My `k=24/32` OS-CFAR missed wideband signals (adopt Claude's per-gain sweep floor) and receiver spurs (adopt LO-shift + gain-step verification). My uniform `50 kHz` grid merges 2–8 VHF/UHF channels; use `12.5 kHz` cells below 1 GHz and `50 kHz` above.
3. **Reshape Slice 1 & coverage boundary:** Full sweep+UI in one day was unrealistic. Start with `ride` ledger + preview. Keep 100% line coverage on pure Rust crates (`rf-dsp`, `rf-scan`, `rf-decoders`, `waveglass-rules`) and test hardware orchestration against `rf-sim`, isolating only tiny `unsafe` FFI shims.

---

## B. The composable core

Every mode—live listening, band scan, wide sweep, watch list, "what is new", recording, and 433/ADS-B/RDS decoding—reduces to **five Rust primitives**:

```rust
pub trait RadioSource: Send {
    fn caps(&self) -> RadioCaps;
    fn tune(&mut self, req: TuneReq) -> Result<SettledSpec, RadioErr>;
    fn next_capture(&mut self) -> Result<Capture, RadioErr>; // IqBlock | SweepBins
}

pub trait Scheduler: Send {
    fn request(&mut self, lease: LeaseReq) -> Result<LeaseId, LeaseErr>;
    fn next_step(&mut self, now: Timestamp) -> Option<TuneStep>;
}

pub struct FrameBuilder; // ONE implementation: native + wasm
impl FrameBuilder {
    pub fn build(&mut self, cap: &Capture, rules: &RuleEngine) -> Frame;
}

pub trait Consumer: Send {
    fn on_capture(&mut self, cap: &Capture, bus: &mut EventBus) {}
    fn on_frame(&mut self, frame: &Frame, bus: &mut EventBus) {}
}

pub trait LedgerStore: Send {
    fn ingest(&mut self, frame: &Frame) -> Vec<ChangeEvent>; // monoid fold
    fn pyramid(&self, q: ViewportQuery) -> PyramidSlice;
    fn emissions(&self, q: EmissionQuery) -> Page<Emission>;
    fn diff(&self, since: Cursor, q: RangeQuery) -> ChangeReport;
}
```

### Three compositions
1. **Today's listening receiver (+ free `ride` scanning + RDS + manual record):**
   `Pipeline(SoapySource | WebUsbSource)` + `Lease::Own(Listen(98.1M))` → `[FrameBuilder → LedgerConsumer(Ride), DemodConsumer(WFM) → RdsDecoder + AudioSink, RecorderConsumer(Trigger::Manual)]`.
2. **Wide sweep + "what is new" + watch-list auto-record:**
   `Pipeline(HackrfSweepSource | SoapySource)` + `Lease::Idle(Plan::from_rhai("wide.rhai"))` → `[FrameBuilder → LedgerConsumer(SqliteStore), RuleConsumer("watch.rhai")]`. "What is new" is simply `store.diff(since, range)`; a `watch.rhai` match emits `Event::Verify(freq)` and `Event::Record(5s)` to `RecorderConsumer`.
3. **433 MHz / ADS-B watch & decode:**
   `Pipeline(SoapySource)` + `Lease::Idle(WatchPlan([433.92M, 1090M]))` → `[FrameBuilder → LedgerConsumer, DecoderConsumer(Rtl433), DecoderConsumer(Adsb)]`, feeding `Evidence::Decoded` straight back into `LedgerConsumer`.

### Single source of truth
**Source of truth:** `waveglass-contract` (extending the open branch's `contract` crate). Every domain type (`Frame`, `Emission`, `ScanPlan`, `LeaseMode`, `ChangeReport`) and operation table (`OpSpec { name, doc, input, output, lease }`) is defined **once** in Rust using `serde` + `schemars`/`utoipa` + `clap` derives.

**Generated automatically from `waveglass-contract`:**
- `axum` HTTP/SSE routes + OpenAPI 3.1 JSON
- Rust MCP tool schemas (stdio + WebMCP, reusing the open branch's MCP server)
- `waveglass` CLI subcommands & flags
- TypeScript types + JSON Schemas for thin UI forms
- API/MCP/CLI Markdown reference docs & Lean 4 test vectors

---

## C. What is deleted

**Strategy: Architectural replacement shipped as a 4-cut strangler.** Open branches already provide ~8,400 lines of Rust (`contract`, `gateway`, `remote`, `rendezvous`, `mcp_server`). Replacing Python and JS logic in four shippable cuts avoids big-bang risk while eliminating Python completely—not prolonging it.

| Cut | Deleted | Replaced by | How it stays shippable |
|---|---|---|---|
| **1. One `Frame` (native+wasm)** | `stations.py`, `stations.js`, `activity.js`, `scanner.js`; DSP/peak/occupancy logic in `demo.js` & `usb.js` | `rf-dsp` + `rf-scan` + `waveglass-rules` (native + `waveglass-wasm`) | Same HTTP/SSE payload; demo & WebUSB immediately emit bit-identical frames to server. |
| **2. Delete all Python** | `radio.py`, `web.py`, `gateway.py`, `devices.py`, `mcp_server.py`, `sim.py`, **all 3,240 lines of Python tests** | `waveglass-radio` (SoapySDR C FFI), `rf-sim` (no numpy), `rf-decoders`, `waveglass-server` (`axum` + open-branch `gateway`/`remote`/`mcp`) | Single `waveglass` binary serves identical `all`/`bridge`/`web` roles and passes existing browser E2E tests. Remove `.py` from repo & CI. |
| **3. Thin JS shell** | Logic in `pan.js`, `demo.js`, `usb.js` (6,101 → **<1,500 lines JS**) | `waveglass-wasm` (`SimSource`, `WebUsbSource`, pyramid viewport, `LedgerStore`) | JS stays strictly thin glue: DOM/Flowbite bindings, ECharts, Canvas 2D blitter, `AudioWorklet` PCM ring, ~120-line `navigator.usb` byte pipe. |
| **4. Rust tooling** | Most of 5,199 lines of `.mjs` build/gate scripts | `cargo xtask` (build, wasm, coverage, benchmarks, schema checks) | Keep only a lean Playwright browser/a11y test suite (~300 lines). |

---

## D. Crates and reuse

```text
crates/
  rf-dsp/              # [native + wasm, standalone] FFT/Welch, OS-CFAR, demod (WFM/NFM/AM)
  rf-scan/             # [native + wasm, standalone] planner, clusterer, CoverageCell monoid, POI, leases
  rf-decoders/         # [native + wasm, standalone] pure streaming Rds, Rtl433, Adsb
  rf-sim/              # [native + wasm, standalone] deterministic RF simulator (replaces sim.py)
  waveglass-contract/  # [native + wasm] single source of truth (types, OpenAPI, MCP, CLI, TS codegen)
  waveglass-rules/     # [native + wasm] sandboxed Rhai: bands, classification, watch, sweep plans
  waveglass-store/     # [native: SQLite WAL | wasm: ring] LedgerStore + zstd int8 PSD tiles
  waveglass-radio/     # [native] SoapySDR C FFI, native libhackrf sweep, WAV/IQ recorder
  waveglass-server/    # [native] axum HTTP/SSE, CLI, + open-branch gateway/remote/rendezvous/mcp
  waveglass-wasm/      # [wasm] thin wasm-bindgen facade for browser demo, WebUSB & viewport
  xtask/               # [dev] unified build, test, coverage, and contract-drift runner
```

**Reusable without waveglass:** `rf-dsp`, `rf-scan`, `rf-decoders`, and `rf-sim` have zero HTTP/UI/waveglass dependencies and can be published directly for any Rust or browser SDR project.

**DRY enforcement rules (CI gates):**
1. **Native/Wasm Parity Test:** Identical `rf-sim` IQ fixtures run through native `waveglass-server` and `waveglass-wasm` must produce byte-identical `Frame`, `Emission`, and `ChangeReport` JSON.
2. **Contract Drift Gate (`cargo xtask check-contract`):** Fails CI if generated OpenAPI, MCP tools, TS schemas, or CLI docs differ from `waveglass-contract`.
3. **Zero-Python & Thin-JS Gate:** Fails CI on any `.py` file, fails if `web/src/*.js` exceeds 1,500 lines, and enforces 100% line coverage + Criterion bounds on `rf-*` and `waveglass-rules`.

---

## E. UI composition

6 GHz overview, band view, and single-channel listening are **the exact same four components** bound to one URL-synced `Viewport { from_hz, to_hz, t_start, t_end, focus_hz }`:

1. **`SpectrumAxis`:** Renders Rhai band allocations, channel raster ticks, and clickable zoom breadcrumbs (`1M–6G > 88–108 FM > 98.1 MHz`).
2. **`SpectrumStrip`:** One Canvas rendering `PyramidSlice` for `[from_hz, to_hz]`. Above one radio span it shows max-hold, median, baseline delta, and hatched fog for unseen cells; zooming within one radio window transitions seamlessly to 30 fps live PSD + draggable VFO passband.
3. **`TimeMatrix`:** Same frequency axis, vertical time axis—sweep-history heatmap (unseen hatched) when zoomed out, live 30 fps waterfall when zoomed into a live window.
4. **`EvidenceDrawer`:** Filtered to `Viewport` (`New | Active | All`), showing the identity ladder, `seen n/m looks` (`3/k` bound), and a persistent Listen/Hold/Skip/Watch/Record bar (bottom thumb bar on phone, side inspector on desktop).

---

## F. Decide

### Order of work (6 slices)
1. **Slice 1 (useful alone, 1–2 days):** `waveglass-contract` (merged with open branch) + `rf-dsp` + `rf-scan` (`FrameBuilder`, `Ride` ledger, `Plan::preview`) compiled to wasm, deleting `stations.js`/`activity.js`/`scanner.js`. Browser demo & WebUSB immediately gain honest observation counts and sweep previews with zero retuning.
2. **Slice 2:** `waveglass-radio` (SoapySDR C FFI), `rf-sim`, `rf-decoders`, and `waveglass-server` (`axum` + open-branch `gateway`/`remote`/`mcp`). **Delete all Python** and enable the zero-Python CI gate.
3. **Slice 3:** Measure real RTL/HackRF settling; ship server-side sweep (`ride | idle | own`), SQLite WAL `LedgerStore`, LO-shift + gain-step artefact verification, wideband floor, and HTTP/MCP `changes` + `explain` tools.
4. **Slice 4:** Collapse `pan.js`/`demo.js`/`usb.js` into `waveglass-wasm`; ship the 4-component semantic-zoom UI with fog, keyboard/touch, and WCAG 2.2 AA.
5. **Slice 5:** Rhai `waveglass-rules` (bands, `shaped` classification, watch rules, sweep plans), generated CLI, recorder consumer, and `cargo xtask` replacing `.mjs` gates.
6. **Slice 6:** Native `libhackrf` firmware sweep (with in-memory rollup), multi-radio scout+listener scheduling, and CI-checked Lean 4 proofs (coverage + DC exclusion, interval-union/monoid accounting, lease safety).

### Three council votes (do not split the difference)
1. **May a scan ever interrupt an active listener without explicit consent (e.g., periodic audio-muting glimpses)?**
   **Vote: NO.** Strict `ride | idle | own` leases only; use a second radio for concurrent wide sweep.
2. **May any DSP, peak-folding, band-plan, or simulator logic remain in JavaScript?**
   **Vote: NO.** 100% of domain logic compiles once from Rust + Rhai to native and wasm; JS is strictly DOM/Canvas/ECharts/AudioWorklet/WebUSB I/O glue.
3. **Should Python be deleted completely in Slice 2 rather than kept alongside Rust during later slices?**
   **Vote: YES.** Open branches already provide `contract`/`gateway`/`remote`/`mcp`; killing Python early eliminates dual maintenance, dual tests, and frame drift immediately.
