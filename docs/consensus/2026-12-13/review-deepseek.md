## 1. Name

Reject `hackrf-web`: it hard-codes one radio and one vendor, and you'd rename it the day you add an RTL-SDR or a Pluto. Reject `sdr-web`: generic, unsearchable, collides with a dozen repos, and says nothing about the *spectrum + listen* thing you actually built. `spectrum-glass` is distinctive but promises a viewer only — it will read as a lie once an AudioWorklet is in the tree.

I'd take **`waveglass`**: short, pronounceable, no meaningful collision, covers spectrum/waterfall/receiver, and "glass" = a pane you look through (extensible to audio). Discoverability in GitHub comes from topics (`sdr`, `soapysdr`, `hackrf`, `waterfall`, `webrtc`) and README keywords, not the name — so pick distinctiveness, then spend the effort on topics and the first 200 words of the README. Keep `hackrf` as a feature, not the identity.

## 2. FM: demodulate on the server

Server-side, PCM to the browser. With one tuner and N viewers, shipping IQ means N × ~1.9 MB/s (240 kS/s complex float32) *and* N demod chains in JS; server demod at 240 kS/s produces 16-bit 48 kHz mono (96 kB/s) once, broadcast to all. CPU is constant, bandwidth ∝ viewers but 20× cheaper, and it's testable in pytest against the same golden vectors as everything else. Browser-side IQ only wins if you want per-viewer independent tuning — which a single device cannot give you anyway.

Pitfalls, in order of how much they'll hurt: (a) **clock drift** between the server's 48 kHz and `AudioContext.currentTime` — a fixed ring buffer clicks every few minutes; you need an underrun/overrun controller or async resampling. (b) **De-emphasis** 75 µs vs 50 µs (region-dependent) applied before any AGC, at the demod rate. (c) **No AGC** — broadcast FM is already peak-limited; scale, don't pump. (d) **Mono first**; stereo needs a 19 kHz PLL, coherent 38 kHz, and pilot hysteresis with mono fallback — ship that as v2. (e) RDS is its own project (biphase, block sync, CRC); give it a dedicated 57 kHz subpath so it never constrains the audio path. Use WebSocket binary frames with an explicit `epoch` and timestamps; `fetch`+ReadableStream works but gives you worse backpressure control.

## 3. Waterfall without starving the thread

The heatmap is the problem: ECharts/zrender rebuilds an element graph of ~40k cells per redraw. Don't optimise it — stop using a chart for it. Keep ECharts for the spectrum line, axes, tooltip, zoom, and pointer linkage; render the waterfall as *pixels*:

- a `<canvas>` of `width × rows`, backing store `Uint8ClampedArray`, one row written per frame via `putImageData(img, 0, head, 0, head, w, 1)`;
- a 256-entry colormap LUT (viridis/inferno) — index = quantised dBFS, so a row is one `fill()`;
- keep the raw dB in a `Float32Array` ring so zoom/tooltip/click-to-tune still work after rescale;
- scroll by index wrap, not `drawImage` of a scrolled copy;
- pause the SSE consumer on `visibilitychange` and drive redraws from `requestAnimationFrame`, not the SSE cadence.

Document that "ECharts is the single chart layer, the waterfall is a texture" so it doesn't read as a rule violation. Skip `echarts-gl`.

## 4. Simulator

Model: calibrated CW tones at known offsets/amplitudes, complex Gaussian noise floor at a stated dBFS/Hz, a **DC spike at 0 Hz** (real on HackRF — your DC-skip logic needs a test), an FM carrier with known deviation carrying a 1 kHz tone (so demod asserts recovered frequency, amplitude, THD), pilot + L−R for stereo, seeded RNG, and a slow fade so a waterfall test can assert rows differ over time. Overload is a *test* (above full scale must produce visible spurious), not a model.

Same simulator in both languages: yes, but **one spec, two implementations tested against golden vectors, never against each other**. A versioned `scenario.json` (emitter list: type, offset Hz, dBFS, modulation, seed) plus checked-in `.f32` IQ for one scenario and expected bins/peaks/demodulated audio with tolerances (1e-3 dB, 1e-4 RMS). A staleness check in CI. This is also the cross-language contract you'll want in Q6.

## 5. MCP + OpenAPI

Tools as verbs: `sdr_status`, `sdr_tune`, `sdr_spectrum(bins, avg)` (one frame — MCP is request/response, not a stream), `sdr_peaks(threshold, max)`, `sdr_presets`, `sdr_waterfall(rows)` (hard-capped), and later `sdr_listen_start/stop` returning a URL, never audio. Resources: `sdr://status`, `sdr://spectrum/latest`, `sdr://bands`, `sdr://openapi.json` — README says resources are for attaching read-only state. **Generate one schema, serve it twice**: OpenAPI 3.1 at `/openapi.json` + a docs page, MCP tool schemas derived from the same file.

Guards: no TX code path exists at all and never will; never expose the raw SoapySDR settings dict (arbitrary device args); tune is a *global* operation on a shared device — issue leases with an `epoch` for optimistic concurrency, rate-limit (1/s per token, 5/s global) so an agent can't sweep and starve a human, and log every tune with token id + epoch. Bearer auth for anything mutating, bound to loopback/tailnet, CORS allowlist; the Pages demo never reaches a real box. Cap `bins`/`rows`/`avg` and concurrent SSE clients — an agent asking for 16384×1000 is a DoS on your own numpy. Release the device on SIGTERM and reap stale handles (a crashed process holding the HackRF locks out SDR++).

## 6. algoglyph + oscilla

The split is sensible; the contract is the risk. Don't build a shared library across Python/TS/WebAudio — share **vectors and a schema**. One versioned frame (`frame/1`): `{t, f0, df, n, values_dbfs[int8-quantised], floor, peaks[{hz,dbfs}]}`, emitted identically by SSE, OpenAPI, MCP resources and the algoglyph plate. One JSON Schema file vendored into all three repos with a hash check (a copy, not a package dependency). Golden vectors pinned by tag + sha256.

oscilla should stay ignorant of SDR: decode PCM in an AudioWorklet → `MediaStreamAudioDestinationNode` → oscilla sees a normal input device. That is testable in a browser with no hardware and needs no protocol changes on their side. algoglyph should be simulated-only (right for a static gallery) but seeded from the *same* scenario spec and vectors — otherwise the plate teaches a different algorithm than the product ships. Ship the main repo first; treat the other two as consumers pinned to a release.

## 7. Extra mile + risks

Cheap wins: an "honesty label" per view (RBW = rate/fft, averaging count, floor, gains, `SIMULATED` banner) — the single most credible thing an SDR tool can show, and you already have the pattern from oscilla; a scriptable `/api/spectrum` JSON for people who won't install MCP; `just demo` / `docker run` on the simulator so nobody needs a radio; a share-capture button that rounds frequencies before export and strips the serial (and a CI grep on the artifact). Say no to stereo+RDS+recording+multi-device in v1.

Top 3 risks: (1) **audio latency and clock drift** — the reason people close the tab; measure round-trip and show it. (2) **shared-tuner social semantics** — one device, N humans, agents that tune; without leases and rate limits the demo fights itself. (3) **simulator/CI drift from hardware** — green CI on a simulator while the hardware path rots; mitigate with golden vectors plus exactly one nightly hardware job running the same Playwright suite, and a gate that fails if that job hasn't passed in 7 days. Also pin one version file read by both the box deploy and Pages — your "trunk is what runs" rule only holds if both serve the same commit.
