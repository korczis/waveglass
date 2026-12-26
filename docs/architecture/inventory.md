# What is built, who says what, and what comes next

Read on 2026-12-26 at `e689307`, for the owner's brief on architecture and runtime extension. The
line numbers are of that revision. The order of work follows ADR 0022 (pull request #94): one path from
the samples to the value is finished before a second is begun.

## Layers today

| Layer | Where | May know |
|---|---|---|
| What is decided: which samples follow which, where to look, what was seen | `native/core` (`spectrum-core`) | nothing: no dependency, clock, thread, file or network (`native/core/tests/pure.rs`) |
| Signal processing | algoglyph, `native/` | the core |
| Rules and records | `protocols/*.rhai`, `bands/*.rhai`, run by `native/rhai` | the host's functions |
| Radio, server | `server/` (Python, on its way to `native/`), `native/server` | all above |
| Page | `src/`; the same Rust as wasm | all above, through the C ABI |

## Facts with more than one author

| Fact | Authors |
|---|---|
| Width and step of a mode | `server/fm.py:16-25`, `src/demo.js:15-17`, `src/bands.js:11-17`, `src/app.js:21-25`, `scripts/figures.mjs:94`; NFM is 12,000 Hz in two of them and 12,500 in a third |
| The list of modes | 16 files, two JSON schemas and `scripts/native.sh` among them |
| Rates and gain steps of a HackRF | `drivers/hackrf.json`, `src/usb.js:26,45-46` |
| Peaks of a spectrum | algoglyph, and a copy in `src/demo.js:68` |
| The highest rate devices are read at | `src/devices.js:8`, `server/devices.py:23`, `native/devices.rs` |

## What can change without a new build

| Level of the brief | Today |
|---|---|
| A. A record of a protocol | The ABI takes any list of records (`wg_devices_records`). No page offers it, the ABI checks only that it is a list, and a new list forgets the devices heard |
| B. A pipeline | No. `server/dsp-chain.json` describes the chain and builds nothing |
| C. Logic in Rhai | A band's script, in the page's editor |
| D. A block compiled apart | No |
| E. A view from a schema | The fields of a device, from `server/kinds.json` |

Rhai runs within 1,000,000 operations, 32 calls, strings of 65,536 and arrays of 16,384. There is no
bound on time.

## What the gates do not see

| Gate | Its denominator | Outside it |
|---|---|---|
| `scripts/proven.mjs` | every `src/**/*.js` and `native/**/*.rs` in git | `protocols/*.rhai`, `bands/*.rhai`; 51 older modules in the baseline |
| `scripts/coverage.mjs` | changed lines; `--whole` for `src/` | a whole-file bound for Rust |
| `scripts/existence.mjs` | the stable features | a module no feature names |

Two lists written by hand had left out `native/core`: the crates whose coverage is read, and the crates
whose tests may be evidence. Both are now derived from the repository.

## Acceptance

The demonstrations of the brief, each with the check that holds it. A row without a check is not done.

| # | Demonstration | State | Check |
|---|---|---|---|
| 1 | A declarative decoder installed, its controls, pages and API appear | missing | |
| 2 | One fixture, native and in the browser's wasm | the device receiver only | `native/tests/blocks.rs`, `test/blocks.test.mjs`: equal reports |
| 3 | A wasm block compiled apart, the host unchanged | missing | |
| 4 | An incompatible package is refused | missing | |
| 5 | A pipeline composed at runtime | missing | |
| 6 | A decoder replaced while other receivers go on | missing | |
| 7 | A runaway extension is contained | operations only, for a band's script | the tests of `native/rhai` |
| 8 | A discontinuity is marked, the state after it is right | the device receiver only | `native/tests/blocks.rs`, and the step "a block lost on its way is said" of `test/e2e.cjs` |
| 9 | A changed package loses its claims | missing | |
| 10 | A module's page leads to its evidence | features only | `scripts/existence.mjs` |
| 11 | A project exported and opened elsewhere | missing | |
| 12 | A module no test imports is refused | JavaScript and Rust | `scripts/proven.mjs` |
| 13 | A missing check cannot become a release | the deploy needs the tests' job | `.github/workflows/ci.yml` |
| 14 | What worked still works | continuously | the browser suites |

## Order of work

1. **Which samples are which** (`native/core/block.rs`): a source, an epoch, the number of the first
   sample, rate, centre, format, and how a block follows the one before. Used by the receiver of devices,
   in the page and on the server.
2. The same for the audio's channel and `/api/iq`, then a bounded ring of the channel, a cut with time
   before the event, SigMF. Demonstrations 8 and 11.
3. A list of records replaced while the devices heard are kept, each reading marked with the revision of
   the record that made it. The page checks a record by the build's own contract. Demonstrations 1, 4, 6.
4. The inspector: a value, its bits, the frame, the checks, the pulses, the samples; what was rejected and
   why. Demonstration 10.
5. One author for the modes: a record per mode, from which the server, the page, the schemas and the MCP
   tools are derived. It is the first descriptor of a component, on something that exists.
6. A block compiled apart and loaded as wasm, then the graph that joins it. Demonstrations 3, 5, 7, 9.

Steps 5 and 6 are the brief's; ADR 0022 puts a graph editor and a catalogue after the first path, and
that stands.

## Known and not yet mended

- After a retune the server holds back the spectrum for 0.12 s and nothing else: sound and IQ go out
  under the new frequency at once (`server/radio.py:40,265`).
- A slow listener's audio and IQ blocks are dropped without a count (`Hub.publish`, `server/radio.py:124`).
- A burst that no record reads, or several do, leaves nothing but a number (`native/devices.rs`).
