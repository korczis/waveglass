# Brief: which advanced DSP belongs in algoglyph next, for waveglass to use (2026-12-26)

The owner's question (Czech): "I have a feeling that algoglyph should implement more advanced DSP
algorithms and that they should be used here in waveglass. Can you discuss it with several AIs?"
You are one of several independent reviewers; you do not see the others. Challenge the premise if
the evidence does not support it. Read only; change nothing.

Sources, under `src/`: `waveglass` (trunk), `waveglass-pr65-rust-radio` (open PR: the server's signal
side ported from Python to Rust), `waveglass-pr64-scanner` (open PR: today's scanner decision),
`algoglyph` (branch dsp-bursts = trunk's dsp plus the burst receiver).

## Facts, checked

- waveglass ADR 0002: algoglyph owns the algorithms (Rust, dependency-free, native and wasm32, C ABI,
  streaming, no allocation while processing); waveglass owns hardware, transport and UI. waveglass
  is receive only: HackRF (8-bit) and RTL-SDR (8-bit); WFM, NFM, AM; 433 MHz OOK; ADS-B.
- algoglyph `dsp` has: NCO, Kaiser FIR, polyphase decimation, rational resampler, FM discriminator,
  de-emphasis, high blend, pilot PLL, stereo, RDS (bursts of 1-2 bits corrected), NFM, AM with
  AGC, FFT, averaged spectrum with floor and peaks, OOK bursts, Mode S, synthetic transmitters, SINAD.
- A text search of that directory finds none of: squelch, Goertzel, CTCSS/DCS, CFAR, notch, LMS/NLMS,
  noise blanker, IQ-imbalance correction, Costas, Gardner. The plates `lms-adaptive-filter`,
  `nlms-adaptive-filter`, `ca-cfar`, `costas-loop`, `gardner-timing-recovery`, `goertzel-algorithm`,
  `spectral-subtraction`, `wiener-filter`, `welch-psd`, `cic-decimator`, `digital-pll`,
  `matched-filter`, `viterbi-convolutional-decoding` exist in its catalogue as `planned` only.
- waveglass trunk pins algoglyph 52e2b958, which is NOT on algoglyph's trunk: its PR #181 is open and
  blocked. Trunk algoglyph has Mode S and the spectrum; the pin's branch has bursts.
- The scanner decision (PR 64) already wants a floor from ordered statistics, 10/7 dB hysteresis,
  image and overload rejection by a second look. Its `spectrum-core` crate says it holds detection.
- On the air a measured station had an audio SNR of about 34 dB, limited by antenna noise.

## Candidates (add, merge or strike)

A. Squelch from out-of-band noise, with hysteresis; CTCSS/DCS by Goertzel.
B. OS-CFAR / ordered-statistic floor for the spectrum, scanner and burst detector.
C. DC removal and blind IQ-imbalance correction (image rejection) in the front end.
D. Impulse noise blanker; automatic notch (NLMS or frequency-domain).
E. Speech noise reduction for AM/NFM (spectral subtraction, Wiener, MMSE-LSA).
F. AFC; synchronous AM (Costas); SSB/CW demodulation.
G. FM: CMA equaliser for multipath; threshold-extending (PLL) demodulator.
H. General digital reception: Gardner/Mueller-Muller timing, Costas, matched filter, FSK/GFSK,
   Viterbi; then AIS, APRS, POCSAG as uses.
I. Modulation classification / cyclostationary features for the scanner.
J. Reassigned or multitaper spectrogram, zoom FFT for the display.
K. Polyphase filter-bank channelizer: many channels of one band at once (all of PMR, airband).

## Answer, at most 900 words

1. Is the owner's premise right? What limits a listener or the scanner today, with evidence (file:line)?
2. Your ranked top five, each: the user-visible gain, why this algorithm and not a simpler one, the
   numeric acceptance test on a synthetic signal AND the one on real IQ, CPU risk in wasm, the
   way it can make things worse.
3. What to refuse or postpone, and why.
4. The boundary: what goes in algoglyph `dsp`, `spectrum-core`, waveglass. Resolve B in particular.
5. The order, given PR 181 blocked, PR 65 and PR 64 open. What must land first?
6. One thing in the current DSP code that looks wrong or fragile, with file:line, if you find one.
Mark each claim you did not verify in the sources as an assumption.
