# Decision (round 3, 2026-12-14)

Both reviewers ([codex](review-codex.md), [deepseek](review-deepseek.md)) answered the
[brief](brief.md). What was done with each finding:

**Done at once** (waveglass after c6638bf, algoglyph 47d27f71):

- `tune` had no `mode`, so an agent on the Airband preset listened with the WFM receiver; it now
  takes `mode`, brings the mode's step, and refuses an unknown argument instead of ignoring it
  (both servers, one schema in `server/mcp.json`).
- `spectrum(points=100)` returned all 1024 bins; it now returns exactly `points` values, the
  strongest bin of each group, in the stdio server and in the page.
- `listen` no longer says its content comes off the air: it returns measurements, not broadcast
  text. Only `receiver` (RDS) does.
- The demo's limits said WFM is 200 kHz wide where its frames and the server say 220.
- The transmitter now pre-emphasises WFM (50 us, the receiver's exact inverse: transmitter to
  receiver flat within 1 dB from 1 to 10 kHz) and limits the audio, after pre-emphasis, to what
  the pilot and RDS leave of 75 kHz (it reached 84.75 kHz at full deviation).

**Next, in this order:**

1. The demo's DSP into a Worker (both reviewers): a hidden tab throttles the main-thread timer
   that paces it, and a 0.1 s block blocks the UI while it runs. The AudioWorklet stays the
   consumer; the wasm DSP allocates and does not belong on the audio thread.
2. A channel width the receiver takes as a parameter, the `tune` tool and the page with
   draggable channel edges (both reviewers' first listener feature).
3. A right-channel tone per stereo station, so stereo is audible in the demo and the simulator.

**Not taken:** deepseek reads the STEREO badge as a lie because `separation` is the share of L-R
the receiver mixes in (from the SNR) and not a measured L/R difference. The badge follows what a
receiver's stereo light means: the pilot is locked and L-R is let in; its tooltip says so, and
`listen` reports the measured `difference_rms` beside it. Smoothing kernels wait until a meter is
shown to be noisy (deepseek), and the live page keeps the server's demodulation until the Worker
path is proven on the demo (both).
