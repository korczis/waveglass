# Review: deepseek, 2026-12-26

Prompt: the brief in [brief.md](brief.md). Its final answer, verbatim:

## 1. Is the premise right?

Partly. The gaps are real, but “more advanced DSP” is not what limits reception most today.

- The listener’s squelch is one hard comparison against one frame’s strongest in-channel bin, referred to the global median floor, with no hysteresis or hang (`waveglass/src/app.js:705-733`). Near threshold it opens and closes on noise; an adjacent carrier inside the measured width opens it.
- The spectrum floor is the median of the whole display (`algoglyph/crates/algoglyph-kernels/src/dsp/spectrum.rs:284-285`), and every peak uses one margin above it (`spectrum.rs:104-109`). A raised floor from a wide signal or occupied band moves the threshold for every other channel.
- Images are rejected after detection by matching peak frequencies and levels (`waveglass/src/activity.js:20-23,44-48`), not corrected in IQ. That catches the predicted pattern, not an image that lands elsewhere.
- Detection is split between Rust peaks and JavaScript signal tracking (`stations.js:63-101` versus the analyser). That split, not the absence of CFAR or Viterbi, is the architectural limit.

The measured 34 dB audio SNR is from the brief; I did not verify it. It suggests noise reduction is not where that station loses quality.

## 2. Ranked top five

**1. A — in-channel squelch first, then CTCSS.** Biggest immediate listener fix. Use channel-band noise power plus hysteresis and hang, not a maximum bin or a simpler fixed threshold; use Goertzel only for one known tone. Synthetic: 30 s noise-only gives zero opens; 100 ms keyed bursts at threshold +8 dB all pass, with ≤1 transition per burst and first syllable retained; 67 Hz tone detected in 250 ms at −6 dB SNR, false detection <10⁻⁴. Real IQ: 20 unkeyed/PTT recordings show no chatter and no clipped replies. CPU is negligible. Worse: excessive hang clips replies, adjacent power opens squelch, and DCS is not a tone.

**2. C — DC removal and blind IQ-imbalance correction.** Removes the centre spike and mirror images at source; this fixes both listening and scanner false hits. A fixed trim cannot follow gain or temperature drift. Synthetic: 5% gain error and 3° phase error improved from roughly −30 dBc image to ≤−45 dBc with <0.1 dB wanted-signal loss; 10% DC offset reduced below −70 dBFS. Real IQ: terminated input loses its centre spur; a known injected tone shows its image ≥30 dB below it. CPU is low and sample-wise. Worse: adaptation can cancel a genuine near-DC or mirror-adjacent signal; freeze it near signal and bound correction gain.

**3. B — ordered-statistic CFAR floor.** Use a local, robust floor rather than a mean: a mean is captured by strong neighbours; a global median is captured by occupancy. Synthetic: target 8 dB above local noise, 40% of bins occupied, optimum rank gives ≥90% detection and ≤10⁻⁴ false alarms per cell; a 6 dB floor step across the band is tracked. Real IQ: on termination, calibrated false hits ≤1 per 10 min per receiver; weakened carriers beside a strong station are found where the global floor misses them. Sorting references per bin is the wasm risk; select a fixed rank and run on the detection grid, never per sample. Worse: CFAR can treat a wideband signal as noise and hide it (“CFAR masking”); use guard cells and two reference scales.

**4. D — impulse blanker and automatic notch.** Time-domain impulses cannot be removed cleanly after they spread through the FFT; drifting carriers cannot be removed by a fixed notch. Synthetic: 100 impulses/s at 20× noise improve audio SINAD ≥6 dB while blanking <2% of samples; an adjacent heterodyne is suppressed ≥20 dB with <0.5 dB wanted-passband ripple. Real IQ: paired airband recordings with and without ignition noise show the gain without lost speech. Blanking is cheap; an adaptive notch needs per-block cost. Worse: blanking destroys OOK and legitimate transients, and notching can remove a wanted carrier; disable blanking for OOK and gate adaptation.

**5. H, restricted — FSK/GFSK reception with symbol timing and CRC/BCH.** Turns 433 MHz and AIS/APRS/POCSAG energy into decoded facts. Zero-crossing alone fails with clock error and low SNR; use matched filtering, discriminator/FSK detector, Gardner or Mueller–Muller timing, then the protocol’s own CRC/BCH. Synthetic: 9600 baud GMSK at ±100 ppm and 12 dB Eb/N0 gives BER ≤10⁻⁴ and 99% valid frames. Real IQ: recorded AIS yields ≥95% CRC-valid frames and clock-loss is reported. CPU is modest at symbol rate. Worse: interference creates valid-looking frames; never say “decoded” without CRC/BCH. Viterbi is unnecessary for AIS/POCSAG unless a convolutional-coded protocol is added.

## 3. Refuse or postpone

- **E:** postpone. WFM already has high blend; noise reduction helps marginal speech only and adds musical-noise and latency risk. Get intelligibility evidence first.
- **G:** postpone. CMA and threshold-extension PLL are large projects for weak WFM fringe, not the current 8-bit front-end limit. Synchronous AM can be a small later addition.
- **I:** refuse for now. There is no labelled corpus; modulation labels from an unvalidated classifier are not evidence.
- **J and K:** postpone. Display zoom does not limit scanning. A channelizer becomes worthwhile when several channels are decoded concurrently; no current UI needs that.
- **F:** SSB/CW are new modes, not repairs. AFC is cheap and worth adding when a drifting mode exists.

## 4. Boundary

- **algoglyph `dsp`:** generic streaming sample kernels: DC/IQ correction, channel noise and tone estimation, blanking/notching, FSK detection and timing, and the CFAR *noise estimator*.
- **`spectrum-core`:** turns estimates into decisions: frames, visits, per-gain floors, thresholds, second looks, signal identity and ledger. **B belongs here as a decision, with its estimator in algoglyph.** It must not become a complete scanner inside algoglyph.
- **waveglass:** hardware, transport, tuning policy, storage, UI, and assembling mode chains. It should not contain signal decisions.

## 5. Order

1. **Unblock algoglyph PR 181.** Both waveglass trees pin `52e2b958`, absent from algoglyph’s trunk. Land that receiver support on algoglyph’s trunk and re-pin; do not build more on an unmerged commit.
2. **Land PR 65** over that trunk pin, removing the Python signal path.
3. **Land PR 64’s decision now**, then its slices 1–2 of the Rust engine before new detection features. Its JavaScript detector must be deleted, not extended.
4. Then add **A** with the receiver, **C**, **B** in `spectrum-core`, then **D** and **H**.

## 6. Fragile code

`activity.js:71-76` opens and records a channel from a single peak ≥10 dB above the global floor, bypassing the confirmation used by `stations.js:19-21,83`. One noise impulse, image or overload product becomes a logged transmission and inflates duty. The echo test removes only the predicted mirror frequencies.

