# Waveglass Scanner — Council, Round 1

## 1. The one idea

**Make the entire spectrum navigable, searchable and historical, even when the receiver is elsewhere.** Open Waveglass and immediately see what was transmitting, what changed, how recently each frequency was observed and what deserves attention next. Select any signal to inspect its history or listen live. Borrow the tuning precision of SDR++ and SDR#, the panoramic acquisition of hackrf_sweep and rtl_power, Uniden’s priority and hold behaviour, OpenWebRX’s shared reception and Kestrel-style baseline comparison. Their respective limitations are fragmented workflows, disconnected acquisition and listening, rigid channel lists, instantaneous bandwidth and specialist complexity. Waveglass should unify these around one persistent observation model. Measure time to first useful discovery, time to reacquire a previously heard signal and how accurately users understand coverage.

## 2. Sweep engine

Move scanning into a persistent Rust service beside the receiver. The browser becomes a client.

### Acquisition arithmetic

Start with conservative engineering assumptions.

- Usable bandwidth `W = 0.75 × sample_rate`. Validate this separately for RTL-SDR.
- Maximum window pitch `S = 0.625 × sample_rate`.
- Divide the requested span into `N = ceil(span / S)` equal tiles.
- Alternate tuning offsets by `±sample_rate/32` between passes to expose DC-blind frequencies. Mask measured unusable bins.
- Budget 120 ms discarded samples and 20 ms valid acquisition per window.

| Receiver | Range | Sample rate | Usable | Windows | Ideal pass |
|---|---|---:|---:|---:|---:|
| RTL-SDR | 88–108 MHz | 2.4 MS/s | 1.8 MHz | 14 | 1.96 s |
| HackRF | 88–108 MHz | 20 MS/s | 15 MHz | 2 | 0.28 s |
| RTL-SDR | 24–1766 MHz | 2.4 MS/s | 1.8 MHz | 1,162 | 162.68 s |
| HackRF | 1–6000 MHz | 20 MS/s | 15 MHz | 480 | 67.20 s |

These are arithmetic estimates excluding additional tuning, transport and processing delays. Measure settling per device, rate and frequency transition. Replace the fixed discard only when sample freshness is demonstrated.

**Firmware sweep deserves a dedicated backend.** Use native libhackrf with exclusive device ownership. The documented 8 GHz/s implies an ideal 0.75-second traversal of 5.999 GHz. Benchmark actual valid coverage, sensitivity and revisit time. Firmware sweep and ordinary streaming have different acquisition characteristics.

### Scheduling

- **Survey:** deterministic full coverage.
- **Explore:** spend up to 20% of acquisition time revisiting interesting regions.
- **Watch:** explicit frequency priorities and revisit deadlines.
- **Listen:** pin the receiver. Continue observing its usable instantaneous bandwidth.

Schedule multiple radios by capability, availability and measured throughput. Prefer a dedicated scout and listening receiver. A shared receiver requires explicit consent before interrupting listeners.

Expose the remaining survey time and missed deadlines.

**Measure** p50/p95 revisit, valid MHz/s, coverage gaps, settling contamination, CPU per observed MHz and listener interruptions.

## 3. Detection and identity

Work on native FFT bins before display downsampling. At FFT 4096, bin spacing is approximately 586 Hz on RTL-SDR and 4.88 kHz on HackRF at the rates above.

1. Estimate local noise using ordered-statistic CFAR across neighbouring reference cells, excluding guard cells, DC and known spurs.
2. Run several integration widths for narrow and wide emissions.
3. Start with provisional thresholds of 10 dB above local noise for entry and 6 dB for exit. Tune against recorded fixtures.
4. Merge adjacent significant bins, bridge small gaps and estimate 99% occupied bandwidth from noise-subtracted linear power.
5. Associate observations using frequency, bandwidth and time tolerances. Preserve ambiguous matches.
6. Confirm persistent emissions after two of three valid visits. Preserve single-visit bursts separately.

An unobserved interval cannot terminate an emission. Its current state becomes unknown.

Keep identity evidence separate.

| Evidence | Display |
|---|---|
| Band plan | Broadcast FM allocation |
| Spectral features | Likely wideband FM |
| Repeated valid RDS decoding | Station name and PI |
| Insufficient evidence | Unknown |

Publish classifier probabilities only after calibration against labelled recordings. Keep levels in dBFS and retain gain, receiver and processing provenance.

### Probability of intercept

For a randomly phased burst of duration `b`, valid dwell `d` and regular revisit `T`, the ideal probability of any overlap is `min(1, (b+d)/T)`.

A 100 ms burst with 20 ms observation every five seconds has only **2.4%** overlap probability. Successful detection may be lower. Periodic transmissions can alias indefinitely.

**Measure** recall by bandwidth, SNR and burst duration, false confirmed emissions per receiver-hour, bandwidth error, identity precision and confidence calibration.

## 4. UI/UX

One application, one frequency axis, three time perspectives — **Live · Survey · History**.

### Desktop

```text
Waveglass   RTL-1   Survey running   68%   [Pause]
[ 88–108 MHz             ] [Explore] [Receivers]

 88        92        96       100       104      108
 ───╱╲──────╱╲╱╲────────╱╲────╱╲──────────╱╲──────
 ████████████████████████████░░░░░░░░░░░░░░░░░░░░
 Coverage age     fresh / older / //// unobserved

 ┌ History · last 24 h ─────────┬ 99.500 MHz ─────┐
 │ ░░█░░░░░█░░░░░░██░░░░░░░░░ │ Broadcast FM    │
 │ ░░█░░░░░░░░░░░░██░░░░░░░░░ │ Seen 4 s ago    │
 │ ░░█░░░░░█░░░░░░██░░░░░░░░░ │ 12/15 visits    │
 └──────────────────────────────┤ 300 ms observed │
 [New 3] [Active 24] [Unknown]  │ [Listen] [Save] │
 Frequency   Evidence    Last   └─────────────────┘
 99.500 MHz  RDS         4 s
```

### Phone

```text
RTL-1       Survey 68%   [Ⅱ]
[88–108 MHz             ▼]
────╱╲────╱╲─────╱╲──────
████████████░░░░░░░░░░░░
[New 3] [Active] [Saved]

99.500 MHz        4 s ago
Broadcast FM      12/15
[Listen] [History] [Save]

101.700 MHz      12 s ago
Unknown           2/15

 Live   Survey   History
```

Use a multiresolution frequency/time pyramid. Aggregate peak power, observed duration, valid visits and latest observation separately. Zoom from 6 GHz to bands to individual channels. Show resolution limits explicitly. Historical zoom never invents detail.

**First 30 seconds:** select a receiver, choose a suggested survey, inspect estimated coverage and listener impact, start, select a discovery, inspect evidence, listen.

| Action | Keyboard | Touch |
|---|---|---|
| Start survey | R | Start |
| Pause/resume | Space | Pause |
| Zoom | + / − | Pinch or buttons |
| Pan | ← / → | Drag |
| Select result | ↑ / ↓ | Tap |
| Inspect | Enter | Open card |
| Listen | L | Listen |
| Hold | H | Hold |
| Skip | X | Skip |
| Save | M | Star |

Use Flowbite components, ECharts summaries and canvas rendering. Supply equivalent accessible tables, visible focus, generous touch targets and non-colour coverage encoding.

Empty states distinguish never observed, observed without detection and filtered results. Disconnection freezes observations with timestamps. Slow scans show measured ETA and bottleneck. Retunes show affected viewers before confirmation.

**Measure** first discovery under 30 seconds on the FM simulator, keyboard-only completion, mobile task success and WCAG 2.2 AA compliance.

## 5. Data model and API

Core entities:

- `Receiver`, `Lease`, `ScanPlan`, `ScanRun`
- `Visit` — actual time interval, valid frequency segments, acquisition profile.
- `Detection` — immutable measured evidence.
- `Emission` — associated detections.
- `Identity`, `Memory`, `Recording`, `CoverageTile`

Separate durable plans from individual executions.

```http
POST /v1/scans/preview
POST /v1/scans
GET  /v1/scans/{id}
POST /v1/scans/{id}/actions
GET  /v1/coverage
GET  /v1/emissions
GET  /v1/emissions/{id}
GET  /v1/changes
POST /v1/listen
GET  /v1/events
```

Example scan:

```json
{
  "id": "s42",
  "receiver": "rtl1",
  "ranges_hz": [[88000000, 108000000]],
  "mode": "survey",
  "dwell_ms": 20,
  "windows": 14,
  "estimated_pass_ms": 1960,
  "state": "running",
  "revision": 3
}
```

Example emission:

```json
{
  "id": "e81",
  "center_hz": 99500000,
  "occupied_hz": 164000,
  "peak_dbfs": -31.4,
  "snr_db": 24.7,
  "last_seen": "2026-12-26T10:00:04Z",
  "valid_visits": 15,
  "hit_visits": 12,
  "observed_ms": 300,
  "classification": "likely_wfm",
  "identity": null,
  "evidence": ["d812", "d833"],
  "profile": "rtl1-p3"
}
```

SSE delivers ordered deltas with durable cursors, `Last-Event-ID` replay and explicit resynchronisation after expiry. Use idempotency keys and revision checks for mutations.

Start with SQLite WAL and compressed spectral tiles. At 7.14 windows/s, 256 bytes of metadata per visit costs approximately 158 MB/day. A further 1,024 one-byte spectral bins per visit cost 632 MB/day before compression. Retain detailed spectra for 24 hours, aggregates for 90 days and saved evidence explicitly. Raw IQ recording stays opt-in.

**Measure** bytes per receiver-day, query latency, replay correctness and recovery after crashes.

## 6. MCP and agents

Expose six tools through both existing MCP transports.

| Tool | Input → output |
|---|---|
| `scan_preview` | ranges, receiver → cost, conflicts |
| `scan_control` | action, plan/id → job, revision |
| `scan_status` | id → progress, coverage, ETA |
| `find_emissions` | filters, cursor → ranked results |
| `spectrum_changes` | since, scope → changes, coverage |
| `listen` | emission, lease → session, URL |

“What is new since yesterday?” becomes one indexed `spectrum_changes` request using an explicit timezone and comparable historical coverage. Return first observations, reappearances, changed signals and previously unobserved areas separately.

Long jobs survive client departure. Return immediately with a job ID. Agents inherit receiver permissions and lease constraints.

**Measure** tool calls per task, response bytes, completion latency and unauthorised retune attempts blocked.

## 7. DX

```sh
waveglass scan preview --band fm
waveglass scan start --range 88M:108M
waveglass emissions --since 24h --json
waveglass simulate --scenario intermittent
waveglass detector new narrow_carrier
```

Rust owns acquisition and DSP. Bounded Rhai scripts express policy.

```javascript
if hit.snr_db > 15 && hit.band == "broadcast_fm" {
  revisit(2000);
  tag("interesting");
}
```

Generate detector scaffolding with typed input, evidence output, fixtures, benchmarks and proof obligations. Run identical vectors through native Rust and wasm.

Simulator scenarios include drifting carriers, short bursts, adjacent strong signals, DC artefacts, stale buffers, receiver loss and competing listeners.

**Measure** ten minutes from scaffold to a working example detector, deterministic replay and native/wasm agreement.

## 8. Proofs and benchmarks

Three Lean 4 priorities:

1. **Coverage:** the planner covers every requested frequency across the offset cycle under stated mask assumptions.
2. **Accounting:** interval union never double-counts observed time, and detected time cannot exceed valid observation time.
3. **Ownership:** scheduler transitions cannot retune a pinned receiver without an authorised lease transition.

Prove the mathematical models and test their correspondence to executable implementations.

Initial acceptance targets on pinned reference hardware:

| Benchmark | Bound |
|---|---:|
| FFT and detection, 4096 bins | p95 ≤ 1 ms/frame |
| Planning 10,000 windows | ≤ 20 ms |
| Indexed changes, million emissions | p95 ≤ 100 ms |
| Visible viewport redraw | p95 ≤ 33 ms |
| MCP summary, 20 results | ≤ 8 KiB |

Every module ships 100% line coverage, a bounded benchmark and applicable Lean proofs. Hardware acceptance additionally requires measured sensitivity and settling distributions.

## 9. Order of work

1. **Day one:** survey preview with exact windows, estimated revisit, coverage limitations and listener conflicts across UI, HTTP and MCP. No receiver movement required.
2. Persistent server-side survey, leases, stop/resume and coverage ledger.
3. Multiresolution panorama, historical navigation and emission selection.
4. CFAR, association, evidence-based identity and change queries.
5. Adaptive scheduling, multi-radio operation and listening handoff.
6. Native HackRF sweep backend, validated against ordinary reception.

**I would refuse to build** fabricated silence indicators, universal transmitter identification, uncalibrated dBm displays, automatic interruption of listeners, private-person tracking, decryption or unlimited default IQ retention.

The defining acceptance test is simple. **For any frequency and time, Waveglass can explain what it observed, what it missed, why it believes a signal exists and how to hear it again.**