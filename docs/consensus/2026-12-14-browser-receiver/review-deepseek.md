# Review: deepseek-v4.1-flash

**Answers**

1. **Framing**: the client reframer (`net()` keeping `held` and processing whole `plan.block*4` chunks) is correct, and keepalive bytes keep 4-byte sample alignment. But the keepalive is not a keepalive: it writes 400 *zero IQ samples into the stream*, which the browser demodulates as signal. The stream also has no end-of-stream marker.
2. **16-bit wire**: quantization (~97 dB) is inaudible, so the format itself is fine. What a listener can hear is the silent clipping at ±1.0 and the 32767-vs-32768 scale mismatch; the fixed 130 kHz passband also sits exactly at the widest width's corner.
3. **Switch**: place (Audio section, above width) and wording are reasonable. Missing: a failure/fallback path, a loading state, an explanation that playback restarts on switching, and that the frequency readings change owner.
4. **Slow network/machine**: unbounded backlog on both the wire (no timeout/abort) and the audio queue (no drop-to-live), so audio drifts behind real time; a slow client leaves the server channelizing with no backpressure.

**Defects, by severity**

1. `server/fm.py` + `server/waveglass.py` — `Channel(rate, offset)` raises for any rate not a multiple of 400 kS/s (2.5 MS/s, 1 MS/s) and is constructed *inside the radio thread's main try*: `rx=browser` at such a rate aborts the shared worker, `streaming=false` for every viewer and listener, then retries and fails again. `tests/test_fm.py` enshrines the raise instead of handling it.
2. `server/waveglass.py` `_iq` — the 400-byte zero keepalive is demodulated as a phase step: a click every 5 s of silence, RDS/stereo upset, and a dead server indistinguishable from a quiet one. Send nothing, or close explicitly.
3. `src/dsp.js` `net()` — no timeout, no abort, no backpressure; every 80000-byte chunk is demodulated and posted immediately, so a slow link/machine grows the stream and player queues without bound; a stalled `/api/iq` freezes audio silently while "this browser" stays selected, with no fallback to the server receiver.
4. `server/fm.py` `Channel.process` — `np.clip(c,-1,1)*32767` silently clips channelizer overshoot (a strong station can clip continuously) and disagrees with the ABI's 32768 full scale; no headroom, no test.
5. `server/fm.py` `IQ_PASS` — equals `MODES["wfm"]["max"]/2`, the filter's *pass* edge, so the widest setting is rolled off before quantization; add margin.
6. `src/app.js` SSE handler — `frame.channel = {bandwidth, ...state.local}` only applies while a player exists and only on SSE frames: paused/loading loses the channel shade and any server fields; readings should follow the owning receiver, not SSE timing.
7. Tests — keepalive, `!res.ok`, `done`, cross-block reassembly, clipping and mode/deemph rebuild are untested; e2e relies on `waitForTimeout(1000)`/`blocks+20` and the server test on wall-clock `took < 4.0`; `iq_seconds` is dead.
$ sed -n '120,200p' server/agdsp.py && echo "---- demo plan ----" && sed -n '120,200p' src/demo.js
