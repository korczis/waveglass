# Design review request: open-source browser SDR spectrum analyser + FM receiver

You are an independent reviewer. Be critical and concrete. Answer in English, max ~700 words,
numbered sections matching the questions.

## What exists (working prototype, private so far)
- A Linux box with a HackRF One (libhackrf 2026.01.3, SoapySDR 0.8, GNU Radio 3.10 installed).
- `server/sdr_web.py`: Python stdlib ThreadingHTTPServer + numpy + SoapySDR. One shared radio
  worker opens the device when the first viewer connects and releases it 3 s after the last one
  leaves (so SDR++ server / SoapyRemote can use the device otherwise). Endpoints:
  `GET /api/status`, `POST /api/tune` (validated: freq 1 MHz-6 GHz, rate in {2,4,8,10,16,20} MS/s,
  fft in {1024..16384}, LNA 0-40/8, VGA 0-62/2, amp bool), `GET /api/stream` (Server-Sent Events,
  10 frames/s, each frame = 1024 max-decimated dBFS bins of a Welch average with a
  Blackman-Harris window, plus up to 5 peaks above median floor + 6 dB, DC bin skipped).
- `server/dsp.py`: pure functions (window, power_spectrum_db, decimate_bins, bin_frequencies,
  find_peaks) with 10 unit tests (synthetic tones land on the right bin at 0 dBFS, etc.).
- Page: one self-contained HTML file (Tailwind 4 + Flowbite 4 admin shell compiled at build time,
  ECharts 6 inlined, no CDN). Live spectrum + peak hold + clickable peaks (click = retune), a
  waterfall, band presets, tuning form, all state in the URL, maximize/Escape, dark mode.
- 13-step Playwright end-to-end test against the real hardware passes.
- Problem found: waterfall as an ECharts heatmap (80 rows x 512 cols, redrawn 5 fps) starves the
  main thread (page.screenshot timed out).

## What the owner wants next
1. Publish as a public GitHub repo with a beautiful README (figures generated at build time from
   repository data, checked in CI for staleness), GitHub Pages demo, CI.
2. Listen to FM broadcast in the browser (wideband FM demodulation, stereo optional, RDS optional).
3. Add an MCP server and an OpenAPI description so AI agents can read status/spectrum and tune.
4. Connect to two existing open-source projects of the owner:
   - "algoglyph": a static gallery of seeded, interactive algorithm visualisations (p5.js, Vite,
     TypeScript), each with an MCP tool. Plan: a new plate "Welch spectrum + waterfall + peak
     finder over a seeded simulated radio" in its Signals wing.
   - "oscilla": a zero-install browser acoustic lab (Web Audio, waveform/spectrum/spectrogram
     views, a node-graph Studio, measurement with honesty labels). Idea: FM audio from the SDR as
     an input source to oscilla.
5. Deployed and verified: the trunk is what runs on the box and on Pages, checked in a real browser.
6. Privacy: the public repo must not contain the host name, device serial, or real captures (local
   FM station frequencies reveal location). Public demo and CI use a simulated radio.

## Questions
1. Name. Candidates: `sdr-web`, `spectrum-glass`, `hackrf-web`. Pick one (or propose a better one)
   and say why, considering discoverability, scope (SoapySDR supports many radios), and the fact
   it may grow into a browser receiver, not just a spectrum view.
2. FM in the browser: demodulate on the server (numpy: decimate to ~240 kS/s, quadrature demod,
   75/50 us de-emphasis, decimate to 48 kHz, stream PCM over WebSocket/fetch to an AudioWorklet)
   or ship IQ to the browser and demodulate in JS/WASM? Latency, CPU, bandwidth, multi-viewer
   sharing of one tuner, testability. Recommend one with the pitfalls.
3. Waterfall rendering at 10 fps x 1024 bins without starving the page, while keeping ECharts as
   the single chart layer (axes, tooltip, zoom). Best approach?
4. Simulated radio for CI and the Pages demo: what should it model so tests are meaningful
   (tones, FM-modulated carriers with audio, noise floor, DC spike, overload), and should the same
   simulator exist in Python (server/CI) and JS (static demo)? How to keep them consistent?
5. MCP + OpenAPI surface: which tools/resources, and what must be guarded (the radio is a shared
   physical device; never transmit)?
6. The algoglyph plate and the oscilla integration: is the proposed split sensible? What is the
   cleanest contract between the three projects (shared DSP spec? shared test vectors? a common
   frame format?)
7. Anything else that would make this "extra mile" without bloating it; and the top 3 risks.
