[0m
> build · deepseek-v4.1-flash-free
Reviewing the design as written. The shape is right (USB on the main thread, DSP in the Worker, fake-device e2e). What will actually break is the sample-rate/filter arithmetic, flow control, and the fact that the test suite would pass with both wrong.

1. **The sample-rate payload is wrong as specified.** The 8-byte body is (converter clock, divider), not (rate, divider): libhackrf's `hackrf_set_sample_rate` derives both, and for rates ≤10 Msps it sends divider 2 and twice the rate as the clock word. Port that function verbatim, clamp 2–20 Msps, display the *actual* rate, and pin the exact bytes for 2.4/8/10 Msps as golden vectors. Sending 2.4e6 with divider 2 gets you 1.2 Msps and a spectrum that still "looks fine".

2. **Filter bandwidth must be computed, not chosen.** Use `hackrf_compute_baseband_filter_bw`: 0.75×rate rounded to the nearest entry of {1.75, 2.5, 3.5, 5, 5.5, 6, 7, 8, 9, 10, 12, 14, 15, 20, 24, 28} MHz → 1.75 MHz at 2.4 Msps, 7–8 MHz at 10. Split into wValue (low 16) / wIndex (high 16), set before RX. Passing the raw rate gives a filter wider than Nyquist and aliases the band edges.

3. **Buffer sizing is 4× too much latency at the default rate.** 4×256 KiB = 1 MiB = 218 ms at 2.4 Msps (52 ms at 10). Size by time: total in flight ≈ 50–100 ms, each transfer 32–64 KiB and a multiple of 512 bytes. Queue the transfers *before* `SET_TRANSCEIVER_MODE 1`, discard the first buffers (ADC/CPLD settle), and never assume `byteLength == length` — short reads happen.

4. **"Zero copy to the Worker" is false, and buffer ownership is undefined.** `postMessage(buf, [buf])` detaches the buffer, so it can't go back into `transferIn`; you need a pool with main→worker→main return and a rule for when the worker holds them all. The wasm call copies into linear memory anyway — budget ~20 MB/s of copying at 10 Msps.

5. **No flow control, no drop policy, no recovery.** Bounded queue, drop-oldest with a visible counter, drop detection by bytes/s vs. rate (the stream has no sequence numbers), and an explicit state machine (granted → opened → configured → streaming → error). `transferIn` rejects on stall: catch, `clearHalt('in', 1)`, and on repeat do mode OFF → `device.reset()` → re-open; auto-fall back to 2.4 Msps on sustained drops. Also tag transfers with a counter and reorder inside the in-flight window — out-of-order completion swaps tens of ms of audio.

6. **Audio clock drift is unhandled.** HackRF and the output device differ by tens of ppm, so a long listen slowly drains or overfills the audio FIFO. Run the sink in an AudioWorklet with a fill-level controller and fractional resampling, or a jitter buffer that drops/duplicates at a threshold. The simulator never exposed this, so it is untested territory.

7. **`navigator.usb` is Window-only.** WebUSB is not exposed in workers, so USB stays on the main thread; keep it minimal — no per-buffer UI state, batch at 10–20 fps, no JSON. True zero-copy via SharedArrayBuffer needs cross-origin isolation, which GitHub Pages can't header; `coi-serviceworker` is the workaround and only worth it if you profile a need.

8. **Discover the endpoint; gate on board and firmware.** Read `device.configuration.interfaces`, assert configuration 1 / interface 0 / alt 0, take the bulk IN endpoint from the descriptor (0x81 on HackRF One, clones/Rad1o differ). `BOARD_ID_READ` (accept HackRF One 2 and its r9 revision), `VERSION_STRING_READ` (warn on pre-2018 firmware), refuse unknown boards rather than poking them.

9. **Request encoding details that stall silently.** All of these are vendor/device: `requestType:'vendor', recipient:'device'` (0x40/0xC0); `recipient:'interface'` (0x41/0xC1) stalls. Gains are *IN* transfers with the gain in `wIndex` and a 1-byte reply you must check (LNA 0–40 step 8, VGA 0–62 step 2, 0xFF = rejected). Order: freq → rate → filter → LNA → VGA → amp → mode RX.

10. **Platform and ownership need a real story.** Windows needs WinUSB via Zadig (libusbK/libusb-win32 won't work) and you cannot detect the binding before `open()`/`claimInterface()` fails, so the explanation must be reactive. Linux needs a udev rule for 1d50:6089. macOS needs nothing but exclusivity: a running `hackrf_transfer`, GQRX, SDR++, or your own Python server makes `claimInterface` fail, and a second tab always fails. Make "device busy / owned by X" a first-class state, and make the USB source and the server source mutually exclusive — the server will not yield the device on its own.

11. **Stop-on-close cannot be guaranteed; don't pretend it can.** `pagehide` is too late for an async control transfer during teardown. Best-effort `mode OFF` + `close()` on explicit Stop and on `pagehide`, and accept that a closed or crashed tab leaves the HackRF powered in RX until replug. Document it, and `device.reset()` on next open if claim fails.

12. **The permission grant belongs to the origin, and your origin is shared.** Every `*.github.io` project page shares `korczis.github.io`, so another project page — or an XSS/compromised CDN script on this one — can silently reopen the radio via `getDevices()` with no prompt. Mitigate with CSP `script-src 'self'`, no third-party scripts, click-to-start every session, and a visible "radio live" indicator. Ship no TX paths (mode 2, TXVGA, bias tee): bias tee into a DC-shorted antenna destroys the front end, and TX from a web page is a regulatory problem you don't need.

13. **The fake tests your understanding, not the device.** Add golden vectors from a real `usbmon` capture (bmRequestType, bRequest, wValue, wIndex, length, bytes) for open/tune/gain/stop, assert order, and assert no TX request was ever sent. Replay a recorded real IQ trace (DC offset, IQ imbalance, idle pattern, short reads) through the DSP path. Keep the Linux manual proof as the acceptance gate, with firmware version and a known station recorded.

14. **Make the fake an actual device model.** Implement `USBDevice`/`USBConfiguration`/`USBInterface`/`USBAlternateInterface`/`USBEndpoint`, `USBInTransferResult`, both control transfers, asynchronous `transferIn` with realistic latency and occasional short reads, a stall for malformed requests, and `getDevices()` returning the same object across reload. A fake that accepts anything proves nothing.

15. **The synthetic station must be analytic.** Generate complex IQ `exp(j(2π·f_offset·t + β·sin(2π·1000·t)))` at the negotiated rate, plus noise and a DC spike. A real cosine in I with Q=0 gives ±f peaks and makes "peak at the station" meaningless. Add a stereo fixture (19 kHz pilot + 38 kHz DSB) if you claim stereo/RDS, and note de-emphasis attenuates the 1 kHz tone by ~1 dB — assert level, not just presence.

16. **Assert the audio from a tap, not the analyser.** Headless Chromium has no audio device and the AudioContext may stay suspended; `--autoplay-policy=no-user-gesture-required` doesn't make a live analyser deterministic. Expose the last ~1 s of demodulated audio through a test-only hook and FFT it in the test; keep the analyser for headed runs.

17. **Spectrum and receiver sanity.** FFT 8k–32k complex points, Blackman-Harris window, 50% overlap, exponential averaging, parabolic peak interpolation, fftshift so 0 Hz is centre, annotate the DC spike. The HackRF's DC offset and IQ image are far worse than the simulator's — add a DC blocker before demod or the tone lands on a spur. Reject offsets outside ±(rate/2 − 100 kHz), keep the listen offset off centre and out of the filter roll-off, and don't assume the LO is exact (irrelevant for WFM, fatal for the SSB/CW you'll want next).

18. **USB 2.0 headroom, power, observability.** 10 Msps = 20 MB/s of payload against a practical ~30–35 MB/s HS ceiling — 10 works with little margin, 20 is not viable over WebUSB; keep the 10 Msps cap honest, default 2.4, surface drops. It's ~500 mA and real heat at 10 Msps; bus-powered hubs brown out. Show firmware, board id, actual rate, gains, throughput, dropped samples, queue depth, FFT time; wire `connect`/`disconnect` for replug; hide the source entirely when `navigator.usb` is absent.

The three that matter: divider/filter arithmetic (1–2), flow control and lifecycle (3–6, 10–11), test fidelity (13–16). The rest is polish.
 **Do the manual proof on macOS first, then Linux, then Windows+Zadig.** macOS has no driver step, so it isolates protocol bugs from udev/WinUSB bugs. Publish measured max sustainable Msps per OS — that is this design's biggest unknown and no fake can answer it.

## What I would change, in order

1. Replace 2.4 Msps with an exact rate (2.0 or 2.5), compute the effective rate from the divider, and let the DSP and the spectrum axis use it; clamp tuning to the baseband filter, not the sample rate.
2. Add the state machine with stop-drain-reconfigure and mode-0-on-connect, plus the drop-oldest buffer pool with a dropped counter and a clip meter in the UI.
3. Fix the two UX claims: Windows-without-WinUSB is "device absent from the chooser", and stop is not instant.
4. Move the origin off `*.github.io` before shipping a persisted USB grant, or explicitly accept that every project site you host can key the radio.
5. Build the fake device as a paced simulator with stalls, short reads and disconnects, and pin the protocol against a captured usbmon trace.
