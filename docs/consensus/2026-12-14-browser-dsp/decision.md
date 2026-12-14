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

**Done next:** the demo's DSP runs in a Worker (both reviewers: a hidden tab throttled the
main-thread timer that paced it, and a 0.1 s block stalled the UI). The page compiles the module
once and hands it to a Worker built from `src/dsp.js`'s own code; the AudioWorklet stays the
consumer. The browser test measures it: at least 15 blocks in 2 s and no main-thread task of
100 ms or more while it plays.

**Next, in this order:**

1. ~~A channel width the receiver takes as a parameter, the `tune` tool and the page with
   draggable channel edges~~ done: `width` (Hz, the whole channel) in the API, `width_khz` in
   `tune`, `bw=` in the link; the page drags the shaded channel's edges (ECharts graphic handles,
   so the library owns the cursor and the spectrum neither pans nor tunes during a drag), a
   slider and `-`/`+` set it too. algoglyph already took the filter (`WfmReceiver::with_channel`,
   `NfmReceiver` `channel_pass`, `AmReceiver` `bandwidth`); WFM passes half the width either side
   and stops 60 kHz further. A test measures a carrier just past the narrow filter at least 40 dB
   below what the wide one lets through, in each mode.
2. ~~A right-channel tone per stereo station~~ done: 99.1 MHz is the left-only stereo test in the
   demo (algoglyph `Transmitter::stereo(0.0)`) and in the Python simulator (L+R and L-R in closed
   form), measured at least 20 dB down on the right once the stereo share has settled.

**Not taken:** deepseek reads the STEREO badge as a lie because `separation` is the share of L-R
the receiver mixes in (from the SNR) and not a measured L/R difference. The badge follows what a
receiver's stereo light means: the pilot is locked and L-R is let in; its tooltip says so, and
`listen` reports the measured `difference_rms` beside it. Smoothing kernels wait until a meter is
shown to be noisy (deepseek), and the live page keeps the server's demodulation until the Worker
path is proven on the demo (both).
