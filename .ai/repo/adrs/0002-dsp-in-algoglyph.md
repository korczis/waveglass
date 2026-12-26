---
schema: adr/v1
id: adr-0002
kind: adr
title: "The receiver's DSP lives in algoglyph and runs in the browser"
status: accepted
date: 2026-12-14
tags:
  - dsp
  - wasm
provenance:
  origin: authored
---

# ADR 0002: the receiver's DSP lives in algoglyph and runs in the browser

- Inputs: `docs/consensus/2026-12-14-dsp/` (brief, codex, deepseek), the owner's orders quoted in
  the brief, and these measurements.

## Context

The first receiver was numpy code in the server, and a station beside a stronger one sounded worse
than it should. Measured:

- Synthetic stereo broadcast through the old chain (`server/fmbench.py`): clean SINAD 67.4 dB;
  with a station +20 dB at 1.9 MHz, **36.1 dB**. The one-stage boxcar decimator folds the
  neighbour into the channel.
- Real IQ from the receiving station (one stereo broadcast, 8 MS/s): the audio SNR is about
  **34 dB** (noise density read from the empty multiplex at 62-100 kHz, which rises as f^2, then
  de-emphasised over 30 Hz-15 kHz): the station is noise-limited by the antenna (its channel is
  only about 17 dB above the band's median at any gain). A first comparison of the old chain
  against a `resample_poly` reference suggested folded neighbours in the treble; it was wrong:
  that reference aliased at its own band edge, and against a long, proper reference both chains
  differ alike, because a weak FM signal's noise passes each channel filter differently and the
  discriminator turns it into treble. What the old chain did to neighbours is proved on the
  synthetic scene above, not on this capture.
- The "5.9 large phase steps per second" of the brief were the measuring decimator's start-up
  transient (all at the start of each capture, at zero amplitude), not drops or clicks: 184 reads,
  no errors, 99.9 % of instantaneous frequency under 42 kHz.

## Decision

1. **algoglyph owns the algorithms.** A `dsp` feature of `algoglyph-kernels` (no dependency,
   alone-buildable like `one-euro`) holds NCO, FIR design (Kaiser), polyphase decimation and
   rational resampling, discriminator, de-emphasis, pilot PLL and stereo matrix, AGC, squelch with
   hysteresis, Welch PSD, peaks and the measures (SINAD, separation). Each user-visible chain is a
   capability with a contract and a fixture (`algoglyph.dsp.*`), so it is an MCP tool natively,
   over HTTP and over WebMCP. Plates explain the blocks; the first is alias folding.
2. **The browser demodulates** (deepseek's option c). The server keeps the hardware, the wideband
   spectrum and a channeliser, and streams the channel as int16 IQ at a rate wide enough for WFM
   (400 kS/s, about 1.6 MB/s per listener); the page runs algoglyph's wasm kernels in an
   AudioWorklet and plays 48 kHz stereo. One implementation of the receiver, the one algoglyph's
   plates show.
3. **The server uses the same crate natively** for its own needs (the channeliser; demodulated
   audio for the MCP `listen` tool and clients without wasm). It is the same Rust code, never a
   second implementation (codex's option b, limited to what the server must do itself).
4. **WebMCP is the inspection path, not the audio path.** A tool call per block cannot meet audio
   deadlines. The page registers waveglass's own tools (tune, status, capture an IQ clip, measure)
   and links each block to its algoglyph plate; algoglyph's tools run on the captured clip.
5. **Interchange, not shared releases.** waveglass pins an algoglyph revision; a clip format
   (`waveglass.iq/1`: JSON header + int16 IQ) and a WAV sidecar carry data between waveglass,
   algoglyph and oscilla.

## Result (2026-12-14, algoglyph#115 at 35ceb60c)

`server/fmbench.py` on the algoglyph receiver: SINAD 69.3 dB with and without the +20 dB
neighbour (was 36.1 with it), neighbour leakage -92.3 dB (was -47.9), pilot -82.5 dB (was
-55.5), 14 kHz at 0.0 dB (was -3.0). On the air the limit is the 34 dB SNR above; what remains to
do for listening is noise-adaptive treble cut (high blend) and, for stereo stations, stereo with
blend, which would cost a 34 dB station about 20 dB more noise without it.

## Order

1. algoglyph `dsp`, slice 1: NCO, Kaiser design, half-band/polyphase decimation, rational
   resampler, discriminator, de-emphasis, with fixtures and the blocker test (target: blocker
   SINAD >= 55 dB, alias rejection >= 80 dB). The radio is rebuilt on it, then measured again.
2. Stereo (pilot PLL, matrix, blend) and a pilot notch; audio at 48 kHz: done, algoglyph
   `dsp::stereo` and `dsp::rds` at efbdd4c2. The PLL's detector is normalised by the pilot's
   level and free-runs without one, so RDS (clocked by pilot/16, carrier 3x the pilot phase,
   tracked by a decision-directed loop) decodes on mono stations too. The stereo share follows
   the measured SNR (`stereo_share`, L-R costing +20.7 dB of noise at 50 us). The simulator
   encodes RDS itself (`server/sim.py`), so the decoder is checked against an independent
   encoder, in CI and in the browser tests. At 93fff5de the decoder corrects bursts of one or two
   bits (a wrong channel bit is two wrong data bits after the differential code) and confirms
   its sync with a second block; on the air block errors fell from 60 to 1, 172 to 40 and 22 to
   0 of about 450, and two stations whose multiplex carries no RDS above the noise no longer
   show a false sync. Stereo stays mostly mono on the air: at the measured 35-45 dB mono SNR,
   full L-R would leave 15-25 dB, so the share follows the SNR as designed.
3. The UI rebuilt for one screen: spectrum and waterfall over most of the viewport with direct
   tuning and draggable filter edges, a receiver strip, a settings panel, memories: done at
   53fe651; the draggable filter edges followed once the receiver took a channel width
   (`width`, the `tune` tool's `width_khz`). From 1024 px up the page does not scroll; the browser test holds it to
   that at 1600x1000 and 1366x768.
4. Noise-adaptive treble cut (a noise estimate from the multiplex above 60 kHz drives a
   variable low-pass): done, algoglyph `dsp::blend` at 7fc1f64b (cuts over 0.5 s, opens over 2 s, so a
   programme's loud and quiet passages do not pump it); on the real capture the
   multiplex density over f^2 is flat from 60 to 140 kHz, so the estimate reads noise there.
   Then squelch with hysteresis, IQ recording, scanner.
5. The browser demodulates (decision 2), first on the public demo: algoglyph `synth::Transmitter`
   at 7a3c61f7 streams a station as IQ (tone, pilot, L-R, RDS, noise) and its ABI
   (`ag_dsp_tx_*`) puts it in the same wasm module as the receiver, so the demo's audio, stereo
   badge and RDS are the receiver's own readings of a signal it had to demodulate, not values
   the page declared. The page offers the stdio MCP server's tools over WebMCP (decision 4),
   from one tool file (`server/mcp.json`). A review round
   ([docs/consensus/2026-12-14-browser-dsp](../../../docs/consensus/2026-12-14-browser-dsp/decision.md)) set
   what follows: the demo's DSP into a Worker (done), then a channel width with draggable edges
   (done, reviewed in [its own round](../../../docs/consensus/2026-12-14-channel-width/decision.md)), then
   audible stereo (done); the live page keeps the server's demodulation until the Worker path is proven.
   Then the live page too ([its round](../../../docs/consensus/2026-12-14-browser-receiver/decision.md)):
   `/api/iq` sends the listened channel at 400 kS/s as 16-bit IQ, and a switch puts the receiver
   in the page's Worker; the server's demodulation stays the default.
   What comes after was put to a council on 2026-12-26
   ([its round](../../../docs/consensus/2026-12-26-advanced-dsp/decision.md)): a local noise floor, a
   squelch in the receiver, the carrier's offset and AFC, CTCSS, then DC and IQ once measured.

## Consequences

The Python DSP in `server/fm.py` stops being the receiver once slice 1 lands; it stays only as a
test oracle until then. Verification on hardware is limited by an 8-bit ADC and a 17 dB channel:
the numbers above 45 dB are proved on synthetic signals, quantised to int8, and say so.

## Since

- Superseded on 2026-12-26: no Python is left. The measuring is `native/bench_receiver.rs`, the simulator with its
  own RDS encoder `native/sim.rs`, and the server calls the receiver in Rust. `server/fm.py`, `server/fmbench.py`
  and `server/sim.py` are gone.
- The kernels run in a Web Worker (`src/dsp.js`); the AudioWorklet only plays what the Worker returns.
- The clip format `waveglass.iq/1` was not built, nor a tool that captures a clip in the page. Saved samples are
  SigMF archives (ADR 0022).
