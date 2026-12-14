# Review: codex (round 3, 2026-12-14)

## 1. Is the transmitter a good broadcast FM model and receiver test source?

It is a useful **loopback test signal**, but its broadcast fidelity is incomplete. `preemphasis()` exists in [synth.rs:10](algoglyph/crates/algoglyph-kernels/src/dsp/synth.rs:10), but the streaming transmitter generates unfiltered tones at [synth.rs:291](algoglyph/crates/algoglyph-kernels/src/dsp/synth.rs:291). That misses broadcast pre-emphasis, especially for higher audio tones.

The stereo components are clocked correctly in principle: L−R uses twice the pilot phase at [synth.rs:308](algoglyph/crates/algoglyph-kernels/src/dsp/synth.rs:308), and RDS uses three times it at [synth.rs:324](algoglyph/crates/algoglyph-kernels/src/dsp/synth.rs:324). But the 0.5 L+R and L−R factors, plus 9% pilot and 4% RDS, can sum beyond the nominal deviation; there’s no composite scaling or limiter. I’d keep it for receiver regression tests, add pre-emphasis, and test composite deviation and RDS against a reference waveform before calling it a station model.

## 2. What breaks first in the main-thread demo, and where should DSP run?

CPU and responsiveness are the first risks as the number of nearby stations grows. Every 0.1 seconds, [demo.js:149](src/demo.js:149) generates 40,000 samples per transmitter, then [demo.js:150](src/demo.js:150) sums their arrays on the main thread. Each `.make()` copies its output, and receiver processing also copies output in [dsp.js:38](src/dsp.js:38), so allocation and GC pressure rise with station count.

Background-tab timer throttling is another failure mode: the pacing loop in [demo.js:160](src/demo.js:160) depends on `setTimeout`, which can delay work and then trigger catch-up bursts. Move simulation and DSP into a **Worker** now, sending output buffers to the existing playback path. The current AudioWorklet handles PCM playback, not the DSP ([audio.js:122](src/audio.js:122)). Use an AudioWorklet for a future real-time DSP path that must meet audio render deadlines; it’s not the best first home for this coarse, 0.1-second demo loop.

## 3. Are the WebMCP annotations right, and what can an agent do?

The annotations mostly fit the tools: status, presets, spectrum, peaks, and receiver are marked read-only; `receiver` and `listen` are marked as containing untrusted, over-the-air content at [webmcp.js:12](src/webmcp.js:12). `listen` can return an audio-derived summary, so that hint is defensible. `tune` and `listen` are not read-only, which is correct: [app.js:1075](src/app.js:1075) can retune the shared page. `consequentialHint: false` is reasonable for a receive-only radio, though these tools do change shared tuning state.

One concrete surface defect: `spectrum` accepts any `points` value from 16 to 1024, but [app.js:1064](src/app.js:1064) falls back to one bin per output point when `1024 % points !== 0`. A request for 100 points therefore returns 1024 values. Resample into exactly the requested number of buckets.

For useful new capability, let an agent set a validated channel width or lower/upper channel edges. `tune` currently offers mode and tuning controls but no width parameter ([mcp.json:69](server/mcp.json:69)); a width control would let an agent narrow a channel around interference or inspect a wider signal.

## 4. What’s the next most valuable step for a listener?

**Draggable channel edges, backed by a channel-width parameter.** The page already plays server-provided audio, so moving live demodulation into a browser worklet is a substantial architecture shift without an immediate listening benefit. Adjustable edges would give listeners direct control over what the receiver passes, particularly when adjacent signals or nonstandard channel widths make the fixed mode widths unsuitable. Tie the edges to the receiver’s actual filter width so the display and demodulation agree.
