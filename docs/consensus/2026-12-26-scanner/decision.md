# Decision: the scanner, and one Rust engine under everything

The council of 2026-12-26: Claude, Codex (GPT-6) and Gemini, two rounds. Round 1 was answered alone,
round 2 after reading the others. The questions are in `brief.md` and `brief-round-2.md`, the
answers in `review-*.md`. This page is what stands; where it and a review differ, this page counts.

The owner required a design without duplication, composable and reusable, for which a radical rewrite
is allowed, and decided that Python goes completely, with everything ported to Rust and Rhai.

## The idea

**A scanner that knows what it has not seen.** It keeps evidence, not a picture: for each piece of
spectrum how often it looked, for how long, and what it found. What nobody looked at is drawn as fog.
"Quiet" always carries its bound. A signal is a thing with a page, a history and a Listen button, the
same to a person, a script and an agent.

## What all three agreed on

1. **One engine decides.** Peaks, signals, names and occupancy are decided once, in Rust, compiled
   native and to wasm. The page, the API and MCP show it. Today a frame is built in three places.
2. **A person who listens always wins.** A scan never takes the radio from a listener, not even for
   180 ms (Gemini proposed that in round 1 and withdrew it).
3. **Replace from outside, rewrite inside.** The HTTP API and the split into bridge and web are the
   seam: a Rust process takes a Python one's place unseen. No long-lived rewrite branch. Each step
   lands on the trunk and deletes what it replaces in the same pull request.
4. **No Python, and no decision in JavaScript.** JavaScript draws, plays and moves USB bytes.
5. **HackRF's firmware sweep comes last.** It serves one radio and needs a second driver path.

## The core: five primitives

No input or output, no thread and no clock inside, so the same code runs in a server and in a browser.

| Primitive | What it is |
|---|---|
| `Block` | samples with the tuning they were really taken at; `epoch` changes with every retune |
| `Stage` | turns one stream into another; a new epoch resets it, in one place |
| `Fact` | what was observed, only ever appended: a look, a hit, a name, a reading, a gap |
| `View` | what is believed: a fold over facts, which can be merged in any order |
| `Plan` | where to look next; a person's dial is a plan too |

Everything is composed of them:

```rust
// today's receiver
let hear = Channel::new(listen).then(Demod::wfm()).tee(Pcm::to(listeners));
// the band scan, all of src/scanner.js
let plan = person.or(Follow::active(band).hang(2500.ms()).or(windows(band).cycle()));
// a wide sweep: seven steps onward, three back to what is new or stale
let plan = person.or(interleave(7, windows(24.mhz()..1766.mhz()).cycle(), 3, Revisit::new()));
// "what is new": a question to the store, not another engine
let new = store.view::<Emissions>().since(cursor);
```

`person.or(...)` is the whole rule of point 2. The recorder and the RDS, 433 MHz and ADS-B decoders
are stages. A watch list is a `Revisit` and a Rhai rule.

**Rust owns mechanisms, Rhai owns policy:** bands, plans, classification, watch rules, thresholds. A
script runs per change of a signal, never per bin, and reaches no hardware.

**An operation is defined once,** as a Rust type with its doc comment. The JSON Schema, OpenAPI, MCP
and WebMCP tools, routes, command line, form, reference and translation keys are generated from it.
`server/openapi.json`, `server/mcp.json` and `server/*.schema.json` become build output.

## Crates

| Crate | Holds | Runs |
|---|---|---|
| `spectrum-core` | primitives, plans, detection, ledger, signals, the axis | native, wasm |
| `waveglass-dsp` (exists) | stages over algoglyph, demodulators, devices, the simulator | native, wasm |
| `waveglass-rhai` (exists) | bands, protocols, rules, plans | native, wasm |
| `radio-source` | SoapySDR through its C API, driver records, later libhackrf | native |
| `waveglass` (exists in open branches) | operations, HTTP, MCP, command line, store, remote | native |
| `waveglass-page` | thin wasm bindings | wasm |

Codex and Gemini drew eleven. Six stand: a crate is split when it has a second user, not before.
`spectrum-core` and `radio-source` know nothing of waveglass, so others can use them.

**Four gates keep it DRY:** the same recorded samples give the same decisions native and in wasm;
`spectrum-core` does not build with a network, clock, thread or file dependency; every operation is
in every projection and all are generated; only the core may construct a frame, a hit or a signal.

## Speed: what was measured

The brief said a retune costs 0.12 s. Two reviewers doubted it for lack of a measurement, so it was
measured on a HackRF One, 40 retunes each, by when the spectrum's shape is the new window's:

| Rate | Clean after, median | 95th percentile | Longest |
|---|---|---|---|
| 8 MS/s | 20.4 ms | 23.2 ms | 23.9 ms |
| 20 MS/s | 13.8 ms | 28.9 ms | 34.4 ms |

At 20 MS/s the measuring script lost samples (420 overflows), so a Rust reader must repeat it. The
RTL-SDR was in use and is not measured: its 0.12 s stands until it is.

| Range | Radio | Windows | One pass |
|---|---|---|---|
| 88-108 MHz | RTL-SDR | 11 | 1.6 s |
| 24-1766 MHz | RTL-SDR | 920 | 133 s |
| 1 MHz-6 GHz | HackRF, 35 ms settle and 10 ms look | 403 | 18 s, estimated |
| 1 MHz-6 GHz | HackRF firmware sweep | - | about 1 s, by its documentation |

A 1 s transmission is then caught by one HackRF pass with a probability of about 5 %, and the screen
says so. Settling becomes a measured value in each driver's record, never a constant in code.

## Detection and identity

- The floor is taken from ordered statistics around each bin, with a second floor per gain setting,
  because a television multiplex wider than the window looks like a raised floor.
- 10 dB opens a signal and 7 dB closes it. Three claimed thresholds for given false alarm rates did not
  survive each other's arithmetic, so the rate is measured on a terminated input before it is stated.
- A new signal gets a second look with the centre moved and one with the gain changed: an image or an
  overload product moves or vanishes, a real signal stays.
- What was not looked at cannot end a signal: its state becomes unknown.
- Identity is a ladder in words, never a percentage: **measured**, **allocated** by the band plan,
  **shaped** like a class, **decoded**. Only a decoder may say decoded.
- After `k` separate visits without a hit, use is under about `3/k` with 95 % confidence. Under 30
  visits the answer is "not enough looks".

## The screen

One axis; at 6 GHz, in a band and on one channel it is the same view at another zoom.

```text
+------------------------------------------------------------------+
| Survey 24-1766 MHz [Pause]   41 %   next pass 1:52               |
| Radio A sweeps      Radio B: you listen to 98.1                  |
+------------------------------------------------------------------+
| ALL   |..FM#|air:.|2m.|////fog////|433#|...|GSM###|///fog///|    |
| LEVEL 88 ___|__||_|___|_||__ 108        now / highest            |
| TIME  one row a pass; unseen is hatched                          |
+---------------------------------+--------------------------------+
| New 4 | Active 31 | All 212     | 433.920 MHz           [Listen] |
| * 433.920  38 kHz  new   21 dB  | decoded: temperature sensor    |
|   446.006  11 kHz  2 m ago      | seen in 14 of 96 visits        |
|   98.100   station name         | why?  evidence  hours of day   |
+---------------------------------+--------------------------------+
| > 98.100   hold   skip   watch   record                          |
+------------------------------------------------------------------+
```

On a phone: the axis, the list, and the player at the thumb. The parts are `Axis`, `Lane` (level,
time, fog, band plan and markers are painters of one lane), `EmissionList`, `EmissionCard`, `Player`,
`OpForm`. The list is also the accessible form of the lanes. Zoom never retunes; Listen does.

First 30 seconds: what the radio already hears is listed at once; "What is around me?" sweeps FM,
airband, 2 m, 433 MHz and PMR; a tap plays. Keys: `A` survey, `[` `]` signals, `Enter` listen, `H`
hold, `X` skip, `W` watch, `N` only new, `Y` why this label. Each has a button.

## API, MCP, command line

```text
POST /api/scans/preview        windows, time, worst gap, who would be disturbed
POST /api/scans     GET /api/scans/{id}     PATCH pause, resume     DELETE
GET  /api/survey?from=&to=&points=          level, visits and age for each point, any zoom
GET  /api/emissions?from=&to=&since=&state=&cursor=        /api/emissions/{id}
GET  /api/changes?since=                    new, gone, changed, and how much was looked at
GET  /api/scans/{id}/stream                 events with Last-Event-ID
```

MCP has five tools: `survey_start`, `survey_status`, `emissions`, `changes`, `explain`. "What is new
since yesterday?" is one call of about 1,500 tokens at most, and it always says how much was looked
at. Text decoded from the air is marked untrusted: anybody can transmit a prompt.

```sh
waveglass survey 88-108 --once --json
waveglass survey 24-1766 --lease idle --until 08:00
waveglass new detector my-sensor     # a Rhai rule, a scenario and a test, reloaded as you type
```

Storage is SQLite: raw maxima for 24 h and hourly rollups for 30 days, about 450 MB for the whole
RTL-SDR range, with a quota.

## Proofs

1. A plan covers every frequency of its range, outside the DC hole, the shifted passes included.
2. `person.or(scan)` never gives a scan step while a person holds the radio.
3. Merging evidence is free of order, loses no visit, and never says quiet under the minimum.

Joining bins into signals regardless of window seams is the fourth, when detection lands.

## Order

| Slice | What lands | What is deleted |
|---|---|---|
| 1 | The open Rust branches; operations defined once; a ledger of what viewers already receive: "seen in n of m visits" in the page, API and MCP. Nothing retunes | `mcp_server.py`, `rendezvous.py`, `remote.py`, `web.py`, `gateway.py`, `discovery.py` in the web role |
| 2 | Simulator, SoapySDR source and radio worker in Rust, compared with Python on recorded samples; settling measured per driver | all Python, tests included |
| 3 | Band scan and wide sweep in the server; history survives a restart | `scanner.js` |
| 4 | The engine as wasm for the demo and USB; the axis and its lanes | the decisions in `demo.js`, `usb.js`, `activity.js`, `stations.js`, `pan.js`; `rows.js` follows if its pull request landed |
| 5 | Changes, second looks, Rhai identity and watch rules, command line | the scripts in `.mjs`, into `cargo xtask` |
| 6 | Several radios: one sweeps, one plays; then the firmware sweep | - |

## Where they did not agree, and what stands

| Question | Votes | Stands |
|---|---|---|
| When does Python end? | Claude, Gemini: slice 2. Codex: slice 4 | Slice 2: the owner decided it, and two servers mean double tests |
| What is first? | Codex, Claude: the ledger. Gemini: the wasm engine | The ledger: useful at once, and touches no radio |
| How much JavaScript may stay? | 500 lines, 1,500 lines, no number | No number: "may draw a decision, never make one", and a ceiling that only shrinks |
| Are scripts and browser tests ported? | Codex: all. Claude, Gemini: Playwright stays | Scripts yes; Playwright specs stay, they drive a browser |
| One wide coverage rule for glue code? | Gemini round 1: no | Yes: a fake C library covers the glue |

## Refused

A second scanner application; "silent" without a bound; a percentage of confidence without a
published confusion matrix; dBm without calibration; interrupting a listener; decryption, or
following people or their devices; a neural classifier before labelled recordings exist.
