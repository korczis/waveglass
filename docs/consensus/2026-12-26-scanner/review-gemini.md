### Challenging Three Premises First

1. **100 % line coverage + Lean 4 everywhere is the wrong boundary.** Enforcing 100 % coverage on USB/FFI glue or DOM canvas code creates mock theater. **Split the architecture**: pure `waveglass-scan-core` (planner, OS-CFAR, segmenter, tracker, POI math) gets 100 % line/branch coverage, Criterion bounds, and Lean 4 proofs; hardware bridges and UI get deterministic RF-simulator integration tests.
2. **Do not stay on SoapySDR for HackRF sweeps.** Plain retuning yields ~8 windows/s (~112 MHz/s). Adding a thin direct `libhackrf` sweep mode in `bridge` unlocks 6–8 GHz/s (~70× faster) and turns 1–6 GHz from a minute-long batch scan into a 1 Hz live radar.
3. **One radio cannot simultaneously listen and scan out-of-band.** Never hide dropouts. Make contention explicit: multi-bridge split (preferred), listen-wins (with free in-span scanning), or opt-in priority glimpse.

---

### 1. The One Idea

**Turn waveglass into a live, baseline-aware "spectrum radar + emission ledger" inside the same SDR screen.** Instead of fleeting waterfalls or offline CSV dumps, the server continuously sweeps beyond the visible span, compares reality against a learned per-frequency baseline, collapses raw bins into persistent, named **emissions** with honest observability math ("observed 0.8 % of the last hour; 4 hits; +14 dB over baseline"), and lets a human—or an MCP agent—click or ask to park and listen in one step.

| Tool | What it gets right | What it gets wrong |
|---|---|---|
| **SDR# / SDR++** | Fluid single-VFO DSP, low latency | No wideband history, baseline diff, or API |
| **hackrf_sweep / rtl_power** | Fast wideband capture, tiny footprint | Offline CSV/PNG dead-end; no demod, identity, or UI |
| **Uniden BCD/SDS** | Hold, avoid, priority, instant audio UX | Blind to spectrum context; channel-list only |
| **OpenWebRX** | Multi-user browser + built-in decoders | Fixed band profiles; no wideband radar or diff |
| **Kestrel TSCM** | Baseline diffing and anomaly alerts | Closed, costly, no open API/MCP or hobbyist DX |

**Measure:** Time from opening page to listening on an active anomaly (`< 10 s`); false anomaly alerts on a quiet baseline (`< 1 / hr`).

---

### 2. Sweep Engine

**Recommendation:** A server-side **Sweep Planner** running in `bridge` (single radio) or `web` (multi-bridge fleet), using weighted round-robin scheduling (default **60 %** active/priority bands, **30 %** discovery sweep, **10 %** quiet-band baseline refresh) and a native `libhackrf` sweep driver alongside SoapySDR.

**Geometry & DC-spike rule:** With 75 % usable span on HackRF (15 MHz at 20 MS/s), a naive 13.5 MHz step overlaps edges but **leaves a blind hole at every window's DC spike** (`center ± 150 kHz`). Fix this either via (a) **native `hackrf_sweep`** (20 MS/s, two 5 MHz interleaved quarters `[-7.5,-2.5]` and `[+2.5,+7.5]` MHz = 10 MHz clean/hop, zero DC spike), or (b) **staggered 2-pass** on SoapySDR (`offset +7 MHz` on odd passes). On RTL-SDR (2.4 MS/s, 80 % usable = 1.92 MHz, 1.8 MHz step, 120 kHz overlap), cutting USB transfer buffers from 256 KB to 16 KB trims stale-sample flush from `120 ms` to `~25 ms`.

**Arithmetic** (4096-pt FFT, Blackman-Harris, 8 non-overlapping averages; CPU `0.25 ms/window`):

| Band & Radio | Mode | Step / Usable | Windows | Dwell | Flush | Sweep Time | Duty Cycle / Freq |
|---|---|---|---|---|---|---|---|
| **88–108 MHz** (20 MHz), RTL-SDR | SoapySDR (120 ms) | 1.8 / 1.92 MHz | 12 | 13.7 ms | 120 ms | **1.61 s** | 0.85 % |
| **88–108 MHz**, HackRF | SoapySDR (120 ms) | 10 / 15 MHz (2-win) | 2 | 1.64 ms | 120 ms | **0.24 s** | 0.68 % |
| **24–1766 MHz** (1742 MHz), RTL-SDR | SoapySDR (120 ms) | 1.8 / 1.92 MHz | 968 | 13.7 ms | 120 ms | **129.7 s** | 0.011 % |
| **24–1766 MHz**, RTL-SDR | Tuned 25 ms flush | 1.8 / 1.92 MHz | 968 | 13.7 ms | 25 ms | **37.7 s** | 0.036 % |
| **1–6000 MHz** (5999 MHz), HackRF | SoapySDR staggered | 14 / 15 MHz | 429 (×2 DC-free) | 1.64 ms | 120 ms | **52.3 s** (105 s) | 0.003 % |
| **1–6000 MHz**, HackRF | **Native `libhackrf`** | 10 MHz clean/hop | 600 hops | 0.41 ms | ~1.0 ms | **0.85–1.0 s** | 0.041 % |

Native `libhackrf` sweep at 600 hops/s uses `~36 ms` CPU/s (< 4 % of one core).

**Coexisting with a listener:**
- **Multi-bridge split (recommended):** Assign HackRF as `sweeper`, RTL-SDR as `listener` (or 2× RTL-SDR). Clicking an emission tunes the listener without interrupting the sweep.
- **Single-radio Listen-Wins (default):** When any client enables audio, out-of-band retuning pauses; **in-span scanning continues for free** inside the active 2.4–15 MHz window.
- **Priority Glimpse (opt-in):** Like Uniden Priority—explicitly mutes audio for a declared `180 ms` every `5 s` to sample one priority band, with a visible badge.

**Measure:** Achieved MHz/s, retune dead-time ratio, listener audio xruns (`0` in Listen-Wins).

---

### 3. Detection and Identity

**Recommendation:** **OS-CFAR + Schmitt hysteresis + seam-aware clustering + layered identity + explicit POI math.**

- **Threshold (OS-CFAR, not CA-CFAR):** Dense bands (FM, 433 ISM) inflate Cell-Averaging CFAR and mask adjacent weak signals. Use Ordered-Statistic CFAR: `G = 4` guard bins per side, `N = 32` training bins, `k = 24` (75th percentile) as local noise floor $L_i$, with an offset $\alpha$ calibrated for false-alarm target $P_{FA} = 10^{-5}$/bin (`~+8 dB` on 8-avg Welch PSD).
- **Hysteresis & merging:** Open a hit at `L_i + 8 dB`, hold down to `L_i + 4 dB` (hangover 3 sweeps). Merge contiguous active bins—**across window boundaries**—when gap $\le \max(2\text{ bins}, 0.2 \cdot \text{RBW})$. Compute `center_hz` (power-weighted centroid), `bw_hz` (`-10 dB` / 99 % power), `peak_dbfs`, and `snr_db`.
- **Layered identity:** (1) Rhai band-plan prior (allocation/channel), (2) spectral-shape & duty tags (`WFM`, `NFM`, `AM`, `burst-FSK`, `wide-OFDM`), (3) active decoders (`RDS`, `ADS-B`, `433 MHz` sensors) whenever a radio parks or dwells.
- **Honesty & POI:** Never report `"silent"`. For a signal with assumed burst duration $T_{\min}$ (default `0.5 s`, user-tunable), single-sweep probability of intercept is:
  $$P_{\text{intercept}} = \min\!\left(1,\; \frac{t_{\text{dwell}} + T_{\min}}{T_{\text{revisit}}}\right)$$
  Every emission and band summary carries `coverage_ratio` (`observed_ms / elapsed_ms`), `looks_count`, `p_intercept`, and `level_unit: "dbfs_uncalibrated"`.

**Measure:** Empirical $P_{FA}$ on a 50 Ω terminator (`< 10⁻⁵/bin`), $P_D$ vs SNR curve in simulator, centroid/BW error (`< ±1 bin`).

---

### 4. UI/UX

One waveglass page—no second app. Scanner is a top-level mode toggle (`Listen | Scan`) that expands a collapsible **Radar Strip** above the waterfall and an **Emission Ledger** beside/below it, all URL-synced (`?mode=scan&span=1M-6G&diff=24h`).

```text
DESKTOP (≥1024px)
┌──────────────────────────────────────────────────────────────────────────────┐
│ waveglass [Listen|SCAN] Bridge: HackRF(sweep) + RTL(listen)  ● 1.1 GHz/s    │
├──────────────────────────────────────────────────────────────────────────────┤
│ [1M–6G] > [430–440 ISM] > [433.92 MHz]   Baseline: 24h [Diff ON]  Cov: 0.04%│
│ ┌─ Wideband Radar (max-hold / median / ▲ new delta) ──────────────────────┐  │
│ │   ▲         ▁▃█▃▁                ▲▲                    ▂▄█▄▂            │  │
│ └─────────────────────────────────────────────────────────────────────────┘  │
├───────────────────────────────────────────┬──────────────────────────────────┤
│ Live Waterfall & VFO (433.0–435.0 MHz)    │ EMISSIONS [All|New(3)|Pinned]    │
│ ┌───────────────────────────────────────┐ │ ▶ 433.920 MHz  +18dB  NEW  [▶]  │
│ │  :::  ||   ::::   ████    :::         │ │   ISM 433 • burst • 4 hits      │
│ │  :::  ||   ::::   ████    :::         │ │   98.400 MHz   +31dB  RDS  [▶]  │
│ └───────────────────────────────────────┘ │   FM "CRo Vltava" • 100% cov    │
│ [Hold] [Avoid] [Record] [Demod: NFM ▾]    │   1090.00 MHz  +22dB  ADSB [▶]  │
└───────────────────────────────────────────┴──────────────────────────────────┘

PHONE (<640px, thumb-first)
┌───────────────────────────┐
│ [Scan ●] 1–6G  Cov 0.04%  │
│ ┌───────────────────────┐ │
│ │ ▲   ▁▃█▃▁    ▲▲  ▂▄█ │ │  ← pinch/drag radar
│ └───────────────────────┘ │
│ [New (3)] [Active] [All]  │
│ ┌───────────────────────┐ │
│ │ 433.920 MHz +18dB NEW │ │  ← tap = park & listen
│ │ ISM • burst • [▶][⊘]  │ │  ← 44×44px Listen / Avoid
│ └───────────────────────┘ │
│ [Hold]  [Pause]  [Tune ▾] │  ← sticky bottom thumb bar
└───────────────────────────┘
```

- **6 GHz → 1 channel zoom:** Multi-resolution PSD pyramid (`6G overview → band → window → channel`). Wheel/pinch zooms smoothly; breadcrumb chips jump levels; crossing into a single window switches seamlessly to live 30 fps IQ waterfall.
- **First 30 seconds:** Opens on a safe preset (`FM + Air + ISM`, or simulated radio in demo), sweeps immediately, baseline warms up (`"Learning baseline: 12/20 sweeps"`), top active/new emissions populate the ledger; one tap parks, plays audio, and surfaces RDS/device decode.
- **10 core interactions (keys / touch, WCAG 2.2 AA):**
  1. `Space` / bottom button: Pause/Resume sweep.
  2. `h` / Hold button: Hold current emission.
  3. `x` / swipe-left: Avoid (mask) emission.
  4. `j`/`k` / vertical scroll: Step through Emission Ledger (roving `tabindex`).
  5. `Enter` / tap card: Park & listen on selected emission.
  6. `d` / Diff pill: Toggle baseline delta view.
  7. `r` / Rec button: Save WAV + IQ/PSD snippet.
  8. `+`/`-` / pinch: Semantic zoom 6 GHz ↔ channel.
  9. `b` / Bookmark: Save to Memories.
  10. `/` / Search bar: Filter by freq, tag, or decoder text (`aria-live="polite"` for new alerts; Okabe-Ito colorblind-safe markers).
- **Empty / error / slow states:** No radio → one-click simulated demo; USB stall → non-modal reconnect banner preserving last snapshot; slow RTL-SDR wideband scan → explicit ETA (`"~2m 10s/pass, 0.01% duty"`) with one-click preset narrowing.

**Measure:** Lighthouse accessibility `100`, INP `< 100 ms`, waterfall/radar render `< 16 ms/frame`.

---

### 5. Data Model and API

**Entities:** `ScanJob`, `SweepTile` (compressed PSD), `Baseline` (per-bin median/MAD/P95), `Emission` (tracked cluster), `Observation` (time-bounded hit), `WatchRule`.

**Endpoints (OpenAPI, same data for UI/CLI/MCP):**
- `POST/GET/DELETE /api/v1/scans`, `PATCH /api/v1/scans/{id}` (pause/hold/mode)
- `GET /api/v1/scans/{id}/stream` (SSE: `tile`, `emission_upsert`, `alert`, `stats`)
- `GET /api/v1/emissions?since=&band=&state=new|active|gone&limit=`
- `GET /api/v1/emissions/{id}/history`, `POST /api/v1/emissions/{id}/avoid`
- `POST /api/v1/baselines/snapshot`, `GET /api/v1/baselines/{id}/diff?since=`
- `POST /api/v1/tune` (existing, now accepts `emission_id`)

```json
// ScanJob
{
  "id": "scn_01J...", "state": "running", "bridges": ["hackrf-0"],
  "ranges_hz": [[1000000, 6000000000]], "mode": "native_sweep",
  "revisit_ms_p50": 920, "coverage_ratio": 0.00041,
  "baseline_id": "bsl_24h_rolling", "listener_policy": "multi_bridge"
}
```
```json
// Emission
{
  "id": "em_433920_a1", "center_hz": 433920400, "bw_hz": 28000,
  "peak_dbfs": -34.2, "snr_db": 18.4, "delta_baseline_db": 16.1,
  "level_unit": "dbfs_uncalibrated", "state": "new",
  "first_seen": "2026-12-25T22:14:03Z", "last_seen": "2026-12-26T00:02:11Z",
  "hits": 14, "looks": 320, "observed_ms": 131, "p_intercept_500ms": 0.54,
  "band": "ISM 433", "tags": ["burst-fsk"], "decoder": {"type": "rtl433", "label": "Oregon-THN132N"},
  "source": {"bridge": "hackrf-0", "detector": "os_cfar_v1"}
}
```

**Storage & size:** SQLite (WAL) for entities/emissions + zstd-compressed `int8` (`0.5 dB` resolution) PSD tile ring buffer. Full 1–6 GHz at 50 kHz bins = `120k bins = 120 KB/sweep` → zstd (~3×) = `40 KB/s` (`3.4 GB/day` raw). With **1-minute median/max rollups** + full-rate tiles kept only ±30 s around anomalies: **~150 MB/day** (`< 5 GB` for 30 days).

**Measure:** `scan_diff` p99 `< 15 ms` over 30-day DB; rolled-up disk write `< 5 MB/min`.

---

### 6. MCP and Agents

Extend the existing stdio MCP and WebMCP with **5 focused tools** (no raw FFT firehose by default):

1. `scan_start(ranges_hz, preset?, bridge?, listener_policy?)` → `{scan_id, est_revisit_ms, p_intercept_500ms}`
2. `scan_status(scan_id)` → `{state, sweep_rate_mhz_s, coverage_ratio, active_count, new_count}`
3. `scan_diff(since, baseline_id?, min_delta_db=6, limit=25, cursor?)` → compact summary of new/changed/departed emissions **plus `coverage_ratio` and `blind_warning`** so agents never claim "nothing transmitted."
4. `emission_inspect(emission_id, include_psd=false)` → full emission, decoder outputs, and optional 64-bin mini-PSD.
5. `watch_rule(action, rhai_script?, rule_id?)` → create/list/delete alert rules.

**"What is new since yesterday?" cheaply:** One `scan_diff(since="24h")` hits indexed `emissions` + `baseline_deltas` in SQLite, returning ~2 KB (`< 800 tokens`) in `< 30 ms`. Long scans run server-side with `scan_id` and push alerts via MCP resource subscriptions (`waveglass://scans/{id}/alerts`).

**Measure:** Tokens per diff query (`< 800`), tool latency p95 (`< 50 ms`).

---

### 7. DX

- **CLI:** `waveglass scan --preset ism --diff 24h --json` (thin client over the HTTP API; works headless on a Pi).
- **Rhai rules:** Reuses waveglass's Rhai engine—one sandboxed function per rule:
  ```rhai
  fn on_emission(e, ctx) {
    if e.state == "new" && e.snr_db > 12.0 && !ctx.in_band("FM") {
      #{ action: "alert", label: "Unfamiliar strong carrier", record_sec: 5 }
    }
  }
  ```
- **Deterministic simulator scenarios:** JSON/YAML fixtures (`scenarios/fm_rds_plus_433_burst.yaml`, `scenarios/terminator_50ohm.yaml`) injecting exact SNR, drift, and burst timing into the existing simulated radio.
- **Add a detector in 10 minutes:** Implement `trait Detector { fn id(&self) -> &'static str; fn analyze(&mut self, slice: &PsdSlice, em: &mut Emission); }` in `crates/scan-detectors/`, register it in one static table, add one simulator fixture test—CI auto-runs coverage and Criterion bounds.

**Measure:** `cargo test` `< 15 s`; time for a new contributor to ship a detector `< 10 min`.

---

### 8. Proofs and Benchmarks

**Three Lean 4 theorems worth proving** (over the pure spec of `waveglass-scan-core`, cross-checked against Rust via `proptest`):

1. **Plan Completeness & DC Exclusion:** For every valid `[f_min, f_max]`, every frequency $f \in [f_{\min}, f_{\max}]$ lies inside at least one window's usable span and strictly outside its masked DC notch.
2. **Seam-Invariant Clustering:** Connected-component merging partitions active bins into disjoint, maximal, strictly ordered intervals, yielding the same `Emission` spans regardless of where window boundaries fall.
3. **Observability Honesty Bound:** Reported `coverage_ratio` $\in [0, 1]$ and $P_{\text{intercept}} \le \min(1, (t_{\text{dwell}} + T_{\min}) / T_{\text{revisit}})$; whenever `coverage_ratio < 1`, status can never evaluate to `"confirmed_silent"`.

**Criterion benchmarks with CI hard bounds (single x86_64/ARM64 core):**
- OS-CFAR (4096 bins, `N=32`): `< 40 µs`
- Clusterer + emission tracker (256 hits): `< 20 µs`
- Full-band baseline diff (120k bins): `< 1.5 ms`
- Pyramid downsample (120k → 1024 bins): `< 2 ms`

---

### 9. Order of Work & Refusals

1. **Slice 1 (1 day, standalone value):** Server-side `ScanJob` + SoapySDR sweep loop + OS-CFAR + `Emission` ledger + SSE + minimal Scanner strip in the existing UI (replaces `src/scanner.js`; survives browser close).
2. **Slice 2:** SQLite WAL + `int8` zstd tile ring + rolling baseline diff + `scan_diff` HTTP & MCP tools + honest `coverage_ratio`/`p_intercept`.
3. **Slice 3:** Native `libhackrf` firmware sweep driver (`1–6 GHz` in ~1 s) + RTL-SDR 16 KB USB flush tuning.
4. **Slice 4:** Multi-bridge fleet scheduler (`sweeper` + `listener`) + 6 GHz→channel semantic pyramid zoom UI.
5. **Slice 5:** Rhai `on_emission` watch rules, CLI `waveglass scan`, `Detector` trait, and simulator test scenarios.
6. **Slice 6:** Lean 4 proofs in CI, Criterion regression gates, WCAG 2.2 AA & mobile touch audit.

**Refuse to build:** Any decryption, IMSI/MAC-tracking, direction-finding, or person-following features; fake `"dBm"` labels without an external calibration reference; a second standalone scanner SPA; stealth audio-interrupting retunes; opaque ML classifiers before deterministic physics + Rhai rules are solid.
