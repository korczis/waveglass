# Review: codex (read-only sandbox), 2026-12-26

Prompt: the brief in [brief.md](brief.md). Its final answer, verbatim:

## Verdict

**Yes, selectively.** Algoglyph should acquire reusable receiver and detection algorithms. Waveglass should resist becoming a demonstration of every planned DSP plate.

Three findings determine my ranking.

- **Listening.** The measured WFM station was antenna-noise-limited at approximately 34 dB audio SNR. The old receiver's adjacent-channel failure was demonstrated synthetically, independently of that recording (`waveglass/.ai/repo/adrs/0002-dsp-in-algoglyph.md:25–36`). There is no demonstrated case here for another elaborate FM demodulator.
- **Squelch already exists**, but JavaScript compares channel strength against the frame median with a single threshold (`waveglass/src/app.js:705–729`). NFM provides discriminator output before audio resampling, an appropriate place for noise measurement (`dsp/narrow.rs:129–141`).
- **Scanning.** Spectrum detection uses a global median of max-pooled display bins (`dsp/spectrum.rs:274–285,103–109`). PR64 estimates only 5% interception probability for a one-second transmission during a wide HackRF pass. Its 20 MS/s experiment suffered 420 overflows (`decision.md:86–103`). Better detection cannot recover unobserved samples.

Below, `dsp/` denotes algoglyph’s kernel DSP directory, and `decision.md` denotes PR64’s scanner decision. **All rankings, predicted gains, CPU assessments and acceptance thresholds below are engineering assumptions and proposals, not measured results.** PR181’s blocked status comes from the supplied brief.

## Ranked top five

### 1. B — Local ordered-statistic detection

Find weak signals beside strong stations and across uneven receiver passbands. A guarded local quantile tolerates contaminated reference cells better than a moving mean. Retain the global median as a baseline.

- **Synthetic:** Sloping 15 dB noise floor, neighbouring +35 dB interferer, +13 dB targets. Detect ≥95% across 10,000 trials at ≤10⁻⁴ false alarms per tested cell.
- **Real IQ:** ≥20% fewer false hits than today's detector at equal labelled-signal recall. Measure terminated-input false alarms separately.
- **Wasm:** Medium. Avoid sorting every neighbourhood independently.
- **Failure:** Dense occupancy raises the estimated floor and hides wide emissions.

### 2. A — NFM noise squelch with hysteresis

Stop listening to idle-channel hiss and reduce chatter. Measure discriminator noise above speech frequencies before audio filtering. Add attack, hang and release. A strong unwanted carrier can fool a power-only gate.

- **Synthetic:** 1,000 speech bursts at ≥15 dB channel C/N. ≥99% open, attack ≤30 ms, idle leakage ≤0.5% of time.
- **Real IQ:** On 100 labelled transmissions, lose ≤2 openings and halve false-open duration versus existing squelch.
- **Wasm:** Low, narrow-rate filters and accumulators.
- **Failure:** Weak speech gets clipped. Provide a bypass. AM needs a separate detector.

### 3. F — Bounded AFC

Keep drifting narrowband signals centred. Start with a confidence-gated, slow frequency-error estimator feeding the existing NCO. A fixed wider filter admits additional noise.

- **Synthetic:** NFM with ±2 kHz initial error and 50 Hz/s drift. Residual ≤150 Hz within one second, ≤0.5 dB SINAD penalty when centred.
- **Real IQ:** Reduce median residual error ≥60% over 30 drifting transmissions, zero adjacent-channel captures.
- **Wasm:** Low at channel rate.
- **Failure:** Locks onto interference or follows modulation. Freeze on closed squelch and reset on retune.

### 4. A — Selective CTCSS detection

Let listeners follow a chosen tone on a shared channel. A small Goertzel bank avoids continuous high-resolution FFTs. **DCS requires separate digital decoding.**

- **Synthetic:** Correctly identify ≥99% of 500 ms tones at 10% deviation, ≥15 dB channel C/N, including adjacent tone choices.
- **Real IQ:** ≥95% correct on 100 labelled calls, ≤1 false opening per hour of unrelated speech.
- **Wasm:** Low for selected tones, moderate for exhaustive searches.
- **Failure:** Slow opening and speech-induced false detections. Preserve initial audio with bounded buffering.

### 5. K — Polyphase channelizer, conditional on profiling

Monitor multiple channels continuously within one captured band. Shared filtering should beat independent receiver chains at sufficient channel counts. PR65 currently constructs individual chains (`native/receiver.rs:99–114`).

- **Synthetic:** Sixteen simultaneous 12.5 kHz channels, ≥60 dB adjacent isolation, ≤1 dB SINAD loss against independent receivers.
- **Real IQ:** Thirty minutes of recorded multichannel traffic, ≥99% event agreement, ≥2× throughput versus sixteen independent chains.
- **Wasm:** High. Require processing within 70% of available block time.
- **Failure:** Channel-edge attenuation, excess latency and wasted computation on sparse bands.

## Postpone

- **C:** Measure DC and image rejection first. Blind correction risks suppressing genuine symmetric signals. Keep PR64’s shifted-centre and gain rechecks.
- **D/E/G:** Require recordings demonstrating impulses, persistent tones, speech degradation or multipath. Adaptive processing can damage wanted audio.
- **Remaining F/H:** Implement synchronous AM, SSB or digital primitives behind a concrete receiver with test vectors.
- **I/J:** Defer classification pending labelled recordings. Zoom FFT is useful when existing resolution demonstrably prevents identification.

## Boundary and landing order

**Algoglyph** owns allocation-free numerical kernels, including guarded local quantiles over unreduced spectral power. **`spectrum-core`** owns detection decisions, 10/7 dB hysteresis, gain-specific reference floors, grouping, second looks and evidence. **Waveglass** owns hardware, configuration, integration and presentation (`decision.md:57–80,105–115`). Preserve the burst receiver’s temporal noise estimator (`dsp/burst.rs:306–331`) until comparative tests justify replacement.

Land PR64’s architectural decision and PR65’s parity work independently. Resolve PR181 and repin both consumers to merged algoglyph before expanding their shared DSP dependency. Both snapshots currently pin `52e2b958` (`native/Cargo.toml:20`). Establish recorded-IQ replay, native/wasm parity and the passive ledger first. Then deliver B and squelch, followed by AFC, tone detection and the channelizer benchmark.

## Concrete defect

`dsp/burst.rs:311` clones the power vector during processing. Lines 294–296 and 438–460 also permit allocation. This contradicts the stated processing contract. Preallocate bounded scratch and output storage, then enforce zero processing allocations with a counting-allocator test.

Read-only source review. No benchmarks or IQ experiments were run.
