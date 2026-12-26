# Council brief: the perfect bandwidth scanner

Three independent AI models answer this. Round 1: answer alone. Round 2: read the other two and say
where they are right, where they are wrong, and what you change. Disagree with the premises where
they are wrong. Do not use tools and do not write files: answer in Markdown only.

## The owner's request (verbatim, Czech, with a translation)

> "at se tri AI poradi a vymysli jak by vypadal dokonaly bandwith scanner se super ui/ux/dx, ale i api/mcp, etc"
> (let three AIs confer and devise what a perfect bandwidth scanner would look like, with super UI/UX/DX, and also API, MCP, etc.)

Read as: a wideband spectrum scanner. It covers far more spectrum than the radio sees at once, finds
who transmits, says what it is, remembers it, and lets a person or an agent go there and listen.

## What exists: waveglass (public, github.com/korczis/waveglass)

- A software-defined radio in the browser. A server beside the radio (roles: all, bridge = one radio,
  web = page over many bridges), Rust DSP kernels (native and wasm), one self-contained page
  (Flowbite, ECharts, canvas waterfall), a static public demo with a simulated radio, WebUSB, English and Czech.
- Radios through SoapySDR: HackRF One (1 MHz-6 GHz, 2-20 MS/s, 8 bit, 75 % of the span usable, DC
  spike, no AGC) and RTL-SDR (about 24-1766 MHz, up to 2.4 MS/s dependable). One radio is one shared
  tuning: every viewer sees and hears a retune.
- Measured: a frame (1024 bins shown, Blackman-Harris, 8 averages at FFT 4096) costs about 0.25 ms
  of CPU; the server throws away 0.12 s after each retune because the RTL-SDR's buffers hold old samples,
  so plain retuning gives about 6-8 windows a second at best. HackRF's own firmware sweep mode
  (up to about 8 GHz/s, per its documentation) is not used: SoapySDR does not expose it. Receiving 8 MS/s with demodulation
  takes about one core today. The new stream draws 30 frames/s; panels count 10 looks/s.
- Today's scan (src/scanner.js) runs in the page and moves the shared dial: it goes from one transmission to
  the next in the window or walks a named band window by window, waits 2.5 s after the last word, has skip. No API or
  MCP for it, no history, nothing past one band, it stops with the page.
- Already there to build on: detected peaks with noise floor; RDS station names; band plans as
  Rhai scripts (allocations, parts, channels); device decoders (433 MHz sensors, ADS-B aircraft);
  activity log per channel; recorder of WAV clips; memories; SSE streams; OpenAPI; a stdio MCP
  server and WebMCP tools (status, bridges, tune, spectrum, stations, devices); URL holds the state.
- Levels are uncalibrated dBFS and the page says so.

## Rules that bind any design

- Honesty: a sweep that looked at a frequency for 20 ms every 5 s must not claim "silent". Every number has a source.
- New code is Rust (server, DSP), Rhai (rules), wasm or plain JS (page). No new Python.
- Every new module: 100 % line coverage, a benchmark with a bound, and a Lean 4 proof of what can be proven.
- One app, no second scanner UI. Same data by UI, HTTP API, MCP. Mobile first, keyboard, WCAG 2.2 AA.
- Receive only. Law differs by country; do not design decryption or following of private people.

## Questions. Answer each with a recommendation, the reason, and what you would measure

1. **The one idea.** What makes this the best scanner a person has used, in one paragraph? What do SDR++, SDR#,
   hackrf_sweep/rtl_power, Uniden-style scanners, OpenWebRX and Kestrel TSCM-like tools get wrong or right?
2. **Sweep engine.** Window plan, overlap, dwell, adaptive revisit, firmware sweep, multiple radios at once. Give the
   arithmetic for: 88-108 MHz, 24-1766 MHz on the RTL-SDR and 1 MHz-6 GHz on the HackRF. How does it coexist with a person listening?
3. **Detection and identity.** Threshold (CFAR?), hysteresis, joining bins into one emission, bandwidth, classification,
   false alarm control, honest confidence, probability of intercept.
4. **UI/UX.** The screen, in an ASCII wireframe for desktop and phone; zoom from 6 GHz to one channel; what a user does in the first 30
   seconds; the ten most important interactions with keys and touch; empty, error and slow states.
5. **Data model and API.** Entities, the HTTP endpoints, the stream, one example JSON of a scan and of an emission; storage and its size.
6. **MCP and agents.** Tools (few), their inputs and outputs, how an agent asks "what is new since yesterday?" cheaply, long scans.
7. **DX.** CLI, scripts (Rhai) for rules, simulator scenarios, tests, how a developer adds a detector in ten minutes.
8. **Proofs and benchmarks.** The three theorems worth proving, and the benchmarks with bounds.
9. **Order of work.** Slice 1 that is useful alone in about a day of work, then up to five more. What do you refuse to build?

At most 1800 words. Be concrete: numbers, names, shapes.
