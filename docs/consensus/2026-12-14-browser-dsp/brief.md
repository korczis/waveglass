# Brief: the browser runs algoglyph's DSP, and the page speaks WebMCP (round 3, 2026-12-14)

waveglass (a browser SDR, receive only) now does two new things, on main at c6638bf:

1. **The public demo demodulates for real.** algoglyph's new `synth::Transmitter`
   (`crates/algoglyph-kernels/src/dsp/synth.rs` in algoglyph PR #115 at 7a3c61f7) streams a station
   as 400 kS/s IQ: a tone (two in stereo), the 19 kHz pilot at 9 %, L-R on 38 kHz, RDS biphase on
   57 kHz locked to the pilot at 4 %, and seeded Gaussian noise. Its ABI (`ag_dsp_tx_*`) sits in the
   same wasm module as the receiver. `src/demo.js` builds one transmitter per invented station
   within the channel plus one carrying only the band's noise, sums them, and feeds algoglyph's WFM,
   NFM or AM receiver (`src/dsp.js`), every 0.1 s on the main thread, paced 0.3 s ahead of the wall
   clock. The page's stereo badge, RDS, SNR and block counts are the receiver's readings.
2. **WebMCP.** `src/webmcp.js` registers the stdio MCP server's tools (one file, `server/mcp.json`)
   on `document.modelContext`; `src/app.js` (`AGENT`) answers them from the radio the page shows:
   status, presets, tune, spectrum, peaks, receiver, listen (captures audio from the player or the
   source and describes it as the server's `describe_audio` does).

Tested: algoglyph unit tests (block-cut equals whole; transmitter -> receiver through the ABI
decodes pilot, PS, RadioText, PI), waveglass unit tests, browser tests in sim, demo and live modes
(30, 30 and 28 steps), including every WebMCP tool called through Playwright's `page.webmcp`.

## Questions

1. Is anything in the transmitter wrong as a model of a broadcast FM station (levels, the RDS
   clocking and shaping, the stereo multiplex), or wrong for testing a receiver with it?
2. Main-thread DSP in the demo: what breaks first (CPU, tab throttling in the background, GC),
   and is a Worker or the AudioWorklet the right home for it now?
3. The WebMCP surface: are the annotations right (read-only; `untrustedContentHint` on receiver
   and listen, since RDS text comes off the air; nothing consequential on a receive-only radio)?
   What should an agent be able to do that it cannot?
4. What is the next most valuable step for a listener: the live page demodulating the server's
   400 kS/s IQ in a worklet, draggable channel edges (needs a channel width parameter), smoothing
   and analysis kernels (EMA, median, Savitzky-Golay, Kalman) for the spectrum and meters, or
   something else?

Answer each question with a recommendation and its reason, briefly.
