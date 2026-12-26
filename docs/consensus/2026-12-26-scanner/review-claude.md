# Round 1: Claude

## 1. The one idea

**A scanner that knows what it has not seen.** Its core is an evidence ledger, not a waterfall: for every slice of spectrum it stores how often it looked, for how long, and what it found. Unseen spectrum is drawn as fog. "Quiet" is a statement with a bound ("300 looks, none above 10 dB: used under 1 % of the time, 95 % confidence"). An emission is an entity with a page, a history and its evidence, and one tap listens to it.

- **SDR++, SDR#:** fluid tuning; no memory.
- **hackrf_sweep, rtl_power:** fast, plain output; bins, not emissions, and silent about missed bursts.
- **Uniden-style:** the best interaction (hold, skip, priority); mostly blind outside programmed channels.
- **OpenWebRX:** right on browser and sharing; not built for discovery.
- **TSCM-like tools:** right on baseline and difference; built for experts.

Measure: time from opening the page to hearing an unfamiliar emission. Target: median under 30 s.

## 2. Sweep engine

Runs in the server, in Rust.

**Plan.** `n = ceil((S - o) / (U - o))`, with span S, usable width U and overlap o. Sweep time is `n x (settle + dwell)`. RTL-SDR: U = 1.92 MHz (80 % of 2.4), o = 25 kHz, dwell 25 ms (14 FFTs of 4096). HackRF: U = 15 MHz, o = 100 kHz, dwell 10 ms (12 FFTs of 16384 at 20 MS/s).

|Range|Windows|Sweep at 120 ms settle|At 10 ms settle (hypothesis)|A 1 s burst is caught, one sweep|
|---|---|---|---|---|
|88-108 MHz, RTL|11|1.6 s|0.39 s|64 % / 100 %|
|24-1766 MHz, RTL|920|133 s|32 s|0.76 % / 3.2 %|
|1 MHz-6 GHz, HackRF|403|52 s|8.1 s|1.9 % / 12 %|
|Same, firmware at 8 GHz/s|-|0.75 s|-|visited every sweep, about 0.4 ms each|

The catch probability is `min(1, (d + dwell - 2m) / T)`, with m = 5 ms of overlap required to detect.

**I dispute the 120 ms premise.** I believe it is our buffering, not the tuner: `rtl_power` retunes with a pause of a few milliseconds and a buffer discard. Smaller buffers should give 10-30 ms, up to 4x faster. Measure first, per driver: step from a known carrier to an empty window and find the first clean sample. The HackRF value is unmeasured and must not inherit the RTL's.

**Firmware sweep** is a survey mode, not the default. It needs libhackrf directly and the whole radio. At about 0.4 ms a look (8192 samples) it finds strong emitters and is poor for weak ones.

**Adaptive.** A fixed 7:3 interleave: seven slots continue the sweep, three revisit (new emission first, then stale watched ones, then the least-seen cells). The full RTL sweep becomes 191 s, and that is the worst gap. Alternate sweeps shift the centre by 300 kHz, which fills the DC hole and exposes receiver artefacts.

**Coexistence.** Each radio has one lease:

- `ride` (default): never retunes. Every frame somebody already receives feeds the ledger, at almost no cost.
- `idle`: sweeps only when nobody listens, and yields within one window when somebody does.
- `own`: an explicit choice, shown to every viewer, with an expiry.

A person's tune always wins; the scan pauses and resumes at its cursor. No stolen gaps: a 145 ms audio hole is a defect. Two radios: one sweeps, one listens. Equal radios split the plan, so time falls as 1/N.

## 3. Detection and identity

**Threshold.** With 14 averages, noise crosses 4.85 dB with probability 1e-7: about 0.3 false bins over the 2.97 million of a full RTL sweep. Keep today's 10 dB open and 7 dB close; list 6-10 dB as `candidate`. **At 10 dB noise is not the false alarm problem; the receiver is.** Images, harmonics and overload dominate. So every new emission gets a second look with the centre moved: a real one stays at its frequency, an artefact moves or vanishes. Local interference survives this test.

**Floor.** Ordered-statistic CFAR (30th percentile over +/-150 kHz) for narrow signals. It fails on DVB-T (8 MHz), which fills several RTL windows and looks like a raised floor. So keep a second floor per gain setting, learned across the sweep, and flag a window more than 6 dB above it as `wideband`.

**Joining.** Bins above the close level join across gaps under 3 bins or a third of the band's channel step, whichever is larger, and across window joins. Bandwidth is the 99 % power width, with the resolution as its error. Keep both mean and maximum: a 120 us ADS-B burst vanishes in a mean.

**Identity is a ladder, not a percentage.**

1. `measured`: frequency, width, level, duty.
2. `allocated`: the band plan says what belongs here.
3. `shaped`: width, raster and envelope fit a class.
4. `decoded`: RDS, ADS-B or a sensor said so.

The UI shows the rung in words. A percentage needs a classifier with a published confusion matrix.

**Silence.** After k independent looks with no hit, the 95 % upper bound on duty is about `3/k`. Below 30 looks the answer is "not enough looks". At 133 s a sweep, 300 looks take 11 hours. Periodic emitters can hide from periodic sweeps, so revisit slots are jittered. It covers only emissions above the stated level.

Measure: recall and false emissions per hour in simulation.

## 4. UI/UX

One new view, **Survey**, in the existing app.

```
DESKTOP
+----------------------------------------------------------------+
| Survey  24-1766 MHz  [Pause]  sweep 3  41 %  next pass 1:52    |
| Radio A: sweeping     Radio B: you listen to 98.1              |
+----------------------------------------------------------------+
| ALL   |..FM#|air:.|2m.|////fog////|433#|...|GSM###|///fog///|  |
| BAND  88 ___|__||_|___|_||__ 108     level now / maximum       |
| TIME  heat map, one row per sweep; unseen cells hatched        |
+--------------------------------+-------------------------------+
| New 4 | Active 31 | All 212    | 433.920 MHz          [Listen] |
| * 433.920  38 kHz  new  21 dB  | decoded: temperature sensor   |
|   446.006  11 kHz  2 m ago     | seen in 14 of 96 looks        |
|   98.100   station name        | why? evidence  | hours of day |
+--------------------------------+-------------------------------+

PHONE
+----------------------+
| Survey 41 %  [Pause] |
| |FM#|air|//fog//|#|  |
| band strip, pinch    |
| New 4  Active 31     |
| 433.920  new   [>]   |
| 446.006  2 m   [>]   |
+----------------------+
| > 98.100  hold  skip |
+----------------------+
```

**Zoom ladder:** everything, service, band, window, channel. Each level reads a precomputed maximum, so a narrow signal never disappears. Below window level it asks before retuning.

**First 30 seconds.** 0 s: what the radio already receives is listed. 3 s: tap "What is around me?", which sweeps FM, airband, 2 m, 433 and PMR first. 15 s: named rows. 30 s: sound. The full range follows.

|Action|Key|Touch|
|---|---|---|
|Start or pause survey|`A` (today's scan key)|button|
|Next / previous emission|`]` / `[`|swipe the player|
|Listen|`Enter`|tap `>`|
|Hold|`H`|long press|
|Skip, with undo|`X`|swipe row left|
|Watch|`W`|swipe row right|
|Zoom, pan|Ctrl+wheel, `,` `.`|pinch, drag|
|Only new|`N`|tab|
|Why this label?|`Y`|tap the label|

Every swipe has a button; keys join the app's one shortcut table.

**States.** Empty: "Nothing above 10 dB in 3 looks. That is not silence." Slow: ETA from measured windows, results as they arrive. Overload: "Too much gain, 12 windows unreliable", with a fix button. Radio lost: data stays, dated. In use: "Paused: somebody listens".

## 5. Data model and API

Entities: `Scan`, `Look` (window, time, gain, clipped), `Cell` (25 kHz ledger entry), `Emission`, `Sighting` (one interval of it), `Change`.

```
POST   /api/scans                 GET /api/scans
GET    /api/scans/{id}            PATCH (pause, resume)   DELETE
GET    /api/survey?from=&to=&points=&since=
GET    /api/emissions?from=&to=&state=&min_db=&cursor=
GET    /api/emissions/{id}        /sightings
GET    /api/changes?since=<cursor or time>
GET    /api/scans/{id}/stream     SSE: look, emission, change, lease
```

Cursors are monotonic; SSE honours `Last-Event-ID`.

```json
{"id":"sc_7","ranges":[{"from_hz":24000000,"to_hz":1766000000}],
 "lease":"idle","state":"running","sweep":3,"progress":0.41,
 "plan":{"windows":920,"settle_ms":120,"dwell_ms":25,"revisit_share":0.3,"worst_gap_s":191},
 "coverage":{"looked":0.98,"unreliable":0.013}}
```

```json
{"id":"em_433920_1","hz":433920000,"hz_error":600,"width_hz":38000,
 "level":{"max_dbfs":-41.2,"snr_db":21.4,"calibrated":false},
 "first":"2026-01-10T08:14:03Z","last":"2026-01-10T09:02:41Z",
 "looks":96,"hits":14,"state":"confirmed","artefact_test":"stayed",
 "identity":{"rung":"decoded","label":"temperature sensor","source":"protocol decoder"}}
```

**Storage.** SQLite in Rust. 24-1766 MHz is 69,680 cells. Raw maxima at one byte: 45 MB a day, kept for 24 h. Hourly rollups at 8 bytes: 13.4 MB a day, 401 MB for 30 days. HackRF full range: 46 MB a day of rollups. Firmware sweeps would write 27.6 GB a day raw, so they roll up in memory. A 1 GB quota drops oldest raw data, then oldest rollups.

## 6. MCP and agents

Four tools:

- `survey_start {ranges, lease, until}` returns `{scan_id, eta_s, worst_gap_s}` at once.
- `survey_status {scan_id}` returns progress and coverage.
- `emissions {from_mhz, to_mhz, since, state, limit=20}` returns compact rows and a cursor.
- `explain {emission_id | hz}` returns evidence, or the silence bound.

"What is new since yesterday?" is `emissions {since:"24h", state:"new"}`: 20 rows at most, plus "4 new, 2 gone, 31 unchanged; 98 % looked at". **Without the coverage figure the answer would mislead.** Target: under 1,500 tokens.

Long scans are server jobs; the agent returns with a cursor. Agents default to `idle`, never taking a listener's radio. Decoded text is marked untrusted: anyone can transmit a prompt.

## 7. DX

```
waveglass survey 88-108 --once --json
waveglass survey 24-1766 --lease idle --until 08:00
waveglass new detector my-sensor
```

```rhai
fn classify(e, band) {
  if band.id == "pmr446" && e.width_hz < 12500 && e.duty < 0.3 {
    #{ label: "handheld radio", because: ["on raster", "narrow", "intermittent"] }
  }
}
```

A rule can claim at most `shaped`; only a decoder may return `decoded`. `new detector` writes the Rhai file, a scenario and a test, then hot reloads it against the simulator: ten minutes.

Scenarios are data with a seed and truth: `quiet`, `city-fm`, `bursts`, `overload`, `image-trap`, `wide-dvbt`, `slow-tuner`, `radio-unplugged`. The simulator must model stale buffers and images.

## 8. Proofs and benchmarks

1. **Coverage.** Every frequency in range lies in some window's usable part, and across two shifted sweeps outside a DC hole.
2. **Bounded revisit.** Under 7:3 every window returns within a stated number of slots, whatever the revisit queue does, while the lease is held.
3. **Honest rollup.** Merging cells is associative and commutative and preserves looks, hits and maxima; "quiet" is never emitted below the minimum looks.

Lean proves the model; vectors generated from it test the Rust.

|Benchmark|Bound|
|---|---|
|One look: detect, join, ledger|2 ms|
|Plan of 920 windows|1 ms|
|Survey query, 2000 points, 30 days|50 ms|
|Survey view drawing|8 ms a frame|
|Yield to a listener|200 ms|

## 9. Order of work

1. **Ledger, riding.** Record every frame already received; `GET /api/survey`, `/api/emissions`, and the list with "seen in n of m looks". No retuning, useful alone.
2. **Settle measurement and server sweep**, with leases and the RTL.
3. **Survey view**: fog, zoom ladder, new and active tabs.
4. **Changes, MCP, CLI.**
5. **Artefact test, wideband floor, Rhai identity.**
6. **Several radios, then firmware sweep.**

I refuse: a second scanner app; confidence percentages without a confusion matrix; decryption, trunk following or tracking a person's device; a neural classifier before labelled data exist; "silent" without a bound; dBm without calibration.
