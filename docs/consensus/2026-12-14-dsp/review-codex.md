# Review: codex (round 2, 2026-12-14)

## 1. Why the real station sounds bad

**Recommendation:** Treat the known aliasing failure as a proven design defect, but don’t assume it explains all the real-station artifacts. Diagnose the live audio with a recorded-IQ replay before blaming CNR or the browser.

**Reason:** The synthetic blocker already costs about **31 dB of SINAD** and raises neighbor leakage to −47.9 dB, so the boxcar decimator is inadequate in a crowded band. The 5.9 large discriminator steps per second are a separate unresolved clue. The **17 dB channel-PSD-to-band-median figure is not a calibrated CNR measurement**; band median includes other signals, and gain invariance alone does not establish an antenna limit. Mono reception of the stereo multiplex should sound like L+R audio, though it lacks stereo. A 50 kHz-to-48 kHz rate mismatch can cause artifacts if handled badly, but is unlikely to explain the whole mess.

**Order to investigate:**

1. **Neighbor aliasing:** already reproduced synthetically; likely serious in-band.
2. **5.9 discriminator steps/s:** potentially severe, but cause unknown.
3. **Channel-filter clipping of real deviation:** plausible; measure occupied bandwidth and discriminator output before and after the filter.
4. **8 MS/s sample loss:** plausible at Python rates; count device overruns, sequence gaps, and block-duration jitter.
5. **Low CNR:** possible, but the stated PSD statistic doesn’t prove it.
6. **Browser resampling:** test with known 1 kHz PCM and queue-depth/underrun logs.
7. **Mono:** a feature gap, not by itself a likely cause of generally bad sound.

**Measure:** Capture timestamped raw IQ plus overrun counters; replay it through each stage while logging filter output, discriminator phase increments, and audio SINAD. Repeat with a strong blocker disabled, and compare server PCM with locally rendered PCM. A phase step present in replay implicates RF/DSP; one appearing only live points toward acquisition or dropped samples.

## 2. Receiver chain to build

**Recommendation:** Build around properly filtered multistage decimation and a 48 kHz output. Make filter passband/stopband specifications explicit; “110 kHz channel bandwidth” is ambiguous unless it says whether that is full or one-sided bandwidth.

**WFM stages:** complex NCO → anti-alias decimator to a convenient rate → channel FIR with flat passband through at least ±60 kHz and strong rejection before the decimated Nyquist limit → quadrature discriminator with deviation calibration → optional 19 kHz pilot PLL and coherent stereo difference recovery → stereo blend controlled by measured pilot lock/SNR → 50/75 µs de-emphasis per channel → resample to 48 kHz. A polyphase Kaiser FIR or cascaded half-band stages are good initial choices; use CIC only with a measured compensator response. Add RDS as an independent 57 kHz subchannel after stereo MPX is stable.

**Other modes:** NFM uses the same tuned/decimated IQ front end, configurable channel FIR (e.g. 12.5/25 kHz channel spacing), discriminator, selectable audio LPF/de-emphasis and squelch. AM uses channel FIR, envelope or synchronous detector, DC removal and slow AGC. SSB needs a narrow channel FIR, complex product detector with BFO, and audio filtering; don’t market it until tested.

**Initial targets:** blocker alias rejection **≥70 dB** at the first decimation; passband ripple **≤0.5 dB**; clean synthetic WFM SINAD **≥60 dB**, blocker SINAD **≥55 dB** at a documented blocker level; stereo separation **≥30 dB** on calibrated tones; steady audio pipeline latency **<100 ms** with no multi-second queue growth. At 2/8/20 MS/s, measure CPU per core and dropped blocks on named reference hardware; don’t promise a universal CPU percentage before that benchmark exists.

**Measure:** Publish swept frequency response, blocker tests, SINAD, stereo crosstalk, end-to-end latency percentiles, CPU, and overrun counts for each supported sample rate.

## 3. Where algorithms live and run

**Recommendation:** Choose **(b), with a staged migration**: make reusable DSP kernels canonical Rust crates in algoglyph, then have the native waveglass receiver call those kernels. Keep the existing Python server/device worker until profiling shows the Rust integration is ready. Option (a) creates two implementations to maintain; (c) makes every listener pay in bandwidth and browser CPU; (d) is not a streaming DSP architecture.

**Reason:** A 250 kS/s complex int16 stream is about **1 MB/s per listener** before protocol overhead, while PCM is far smaller. Browser demodulation can be a later opt-in for local IQ inspection, but it should not be required for reliable listening. WebMCP tool calls are discrete page actions, not a bounded-latency per-block transport; use them for tune/status/analysis and algorithm inspection beside the real-time path.

**Contract:** Versioned capability IDs and parameter/output schemas, published Rust crate versions, and fixed binary fixtures with hashes. Require native Rust and WASM kernels to match fixtures; keep Python only as an oracle during migration, not a permanent second DSP implementation. Publish explicit compatibility policy and license metadata.

**Measure:** Compare Rust native and WASM outputs against fixtures; benchmark native CPU, browser CPU/battery, and per-listener network use. Verify audio deadline misses under sustained load.

## 4. Algoglyph catalogue

**Recommendation:** Add capabilities in dependency order and deliver alias-resistant WFM mono first.

**Order:**

1. Complex signal basics: NCO/mixer, FIR design/application, decimation/resampling, IQ formats.
2. Receiver blocks: discriminator, AM envelope/synchronous detector, de-emphasis, AGC, squelch/hysteresis.
3. Analysis: PSD/FFT, peak/floor estimation, SINAD, deviation and clipping metrics.
4. WFM stereo: pilot PLL, 38 kHz recovery, matrix, blend; then RDS subcarrier/clock recovery, block sync and CRC.
5. Later: noise reduction, adaptive filtering, scanners and digital decoders only when a specific use case justifies them.

**Plates:** FIR/decimation aliasing, discriminator, FM multiplex/stereo, PLL lock, squelch hysteresis, and spectrum/noise-floor estimation. Basic gain conversions, window tables and utility resamplers can be kernels with concise docs and fixtures.

**First slice:** Filtered decimation plus discriminator and de-emphasis with a blocker fixture. It directly addresses the measured defect.

**Measure:** Each capability has a versioned fixture, numeric tolerances and a plate showing input, output and failure mode; verify the first slice restores the blocker SINAD target.

## 5. UI

**Recommendation:** Keep the Flowbite shell as framing, but give radio controls and evidence priority over admin-style cards.

**Five changes:**

1. Make frequency, mode, signal strength, squelch and audio state a persistent receiver strip.
2. Give spectrum and waterfall most of the viewport, with linked tuning cursor and channel bandwidth overlay.
3. Put mode-specific controls in a compact side panel; make gain, bandwidth and de-emphasis immediately reachable.
4. Add a useful station/memory list with frequency, mode and lock/signal state.
5. Show truthful diagnostics: simulated/live, sample rate, filter width, overload/underruns and audio latency.

“Ergonomics first” means **one-screen operation at desktop sizes**, keyboard tuning and shortcuts, sensible focus order, and touch targets for tablets. It does not mean forbidding scroll on small screens; use responsive collapse there.

**Measure:** Run timed novice tasks (tune, select mode, save memory, recover from overload), keyboard-only and touch checks, and track clicks/time/errors against SDR++/SDR# reference workflows.

## 6. Functionality beyond listening

**Recommendation:** Prioritize: **stereo → memories/bookmarks → bandwidth/filter control → RDS PI/PS/RT → audio recording → scanner/band activity → squelch hysteresis → IQ recording → multiple VFOs → noise reduction → signal identification → ADS-B/other digital decoders.**

**Reason:** Stereo and RDS complete the broadcast FM experience; memories, filter controls and audio recording improve everyday radio use. IQ recording, multiple VFOs, and specialized decoders expand scope, resource use and testing burden. Squelch should move earlier if NFM operation is a primary use case; its hysteresis is a reliability feature.

**Measure:** For each addition, define a user task and fixture: stereo separation; RDS decode rate/error rate; scanner detection/miss rate; recording playback fidelity and metadata; squelch chatter rate. Don’t count a feature as done merely because its controls exist.

## 7. Mutual tech demo

**Recommendation:** Integrate through versioned artifacts, not shared release timing. Waveglass uses released algoglyph kernels; algoglyph accepts exported IQ plus metadata; oscilla imports exported audio.

**Reason:** The demo is honest when the same tested algorithm and captured data can be traced across projects. Avoid making a Pages demo or receiver depend on the other project being deployed live.

**Contract:** Publish capability IDs, crate/WASM versions, fixture hashes and a small IQ/audio interchange format with sample rate, center frequency, scaling, timestamps and provenance. Waveglass can link DSP stages to plates; algoglyph can load a user-provided IQ clip; oscilla can accept a WAV export until it supports WAV import directly.

**Measure:** Reprocess one captured IQ fixture through the released kernel and plate, then compare output hashes/tolerances; import the resulting audio into oscilla and verify sample rate, duration and analysis values. Test each project against pinned artifacts independently.

## 8. Risks

**Recommendation:** Treat WebMCP as an optional demo interface, keep conventional controls and HTTP/MCP working, and use only MIT-compatible DSP code with documented provenance.

**Reason:** As of **13 December 2026**, WebMCP remains an experimental origin-trial feature in Chromium, with API changes in recent releases; it is not a dependable baseline for a radio UI or its real-time path. [Chrome’s WebMCP guide](https://developer.chrome.com/docs/modern-web-guidance/guides/webmcp/webmcp) describes it as early preview and experimental; the [API update log](https://developer.chrome.com/docs/ai/webmcp/updates) documents recent changes. Browser-side DSP also risks thermal load and battery drain, especially on mobile. Golden vectors are useful, but should include independent expected results and tolerances so Rust, Python and JS don’t merely agree on the same bug.

**Measure:** Track browser compatibility and registration failure, CPU/battery and audio underruns on supported devices, license/SBOM review, and cross-language fixture agreement in CI. The plan fails if the radio still drops samples at target rates, the browser audio queue grows without bound, or no one owns the fixture/version compatibility policy.
