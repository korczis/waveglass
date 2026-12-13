## 1. Name

**Choose `sdr-web`.** It’s short, searchable, and describes the browser interface without tying the project to HackRF or limiting it to a spectrum display. SoapySDR support is a stronger long-term story than HackRF-specific branding. Check the name’s availability before publishing; if it’s taken, use a similarly descriptive variant.

## 2. FM demodulation

**Demodulate on the server and share one PCM stream per tuner configuration.** Shipping IQ would consume substantially more bandwidth per listener and move resampling, demodulation, and device-specific behavior into every browser. Server-side DSP is easier to test against known input and output vectors.

Decimate with proper anti-alias filtering before the quadrature discriminator; then apply de-emphasis and resample to 48 kHz. Start with mono. Add stereo and RDS only after validating their filtering, pilot handling, and CPU costs. Make de-emphasis selectable for 50 µs and 75 µs, and document the setting.

Fan out audio from the shared worker rather than running a demodulator per viewer. A PCM stream feeding an AudioWorklet is a reasonable first design; include sequence numbers or timestamps and a bounded buffer so clients can handle underruns without unbounded latency. Define what happens when viewers request different frequencies or rates: they share one tuner, so tuning is shared state.

## 3. Waterfall rendering

Replace per-cell heatmap updates with a **single raster image**: keep a circular history buffer, colorize it in a worker, and give ECharts one image through a custom series. Let ECharts continue to own the axes, zoom, and tooltip; map the image to the chart’s coordinate system and clip it to the plot area.

At 10 fps, 1024 bins is manageable as pixels. The expensive part is creating and managing thousands of chart data items on every update. Avoid rebuilding the chart or allocating a new large buffer per frame. Verify that ECharts’ image path works with the chosen renderer and zoom behavior.

## 4. Simulated radio

Model seeded noise, configurable tones, a DC spike, overload/clipping, and FM carriers with deterministic audio. Include cases for weak signals, overlapping peaks, and signals near the tuning edge; otherwise CI will miss important behavior.

Use the same **scenario format and signal model** in Python and JavaScript because Pages must run without a server. Specify the seed and PRNG, then check in small Python-generated golden vectors—input IQ and expected spectrum/peak results, plus FM audio where useful. Test both implementations against those vectors with tolerances for floating-point differences. Don’t rely on a handful of screenshots as the parity check.

## 5. MCP and OpenAPI

Expose status and a spectrum snapshot as read-only operations, plus an explicit tune operation with the same validation as the HTTP API. Document whether spectrum is a snapshot or a live stream; don’t make agents infer that from implementation details.

Tuning changes the shared physical receiver for every viewer. Require authentication, bound request rates, validate all parameters server-side, and make the shared effect clear to callers. Keep the hardware path receive-only: expose no transmit controls, and enforce RX-only behavior at the device integration boundary as well as in the API. Don’t expose the box directly to the public internet without an access-control plan.

## 6. algoglyph and oscilla

The split makes sense: algoglyph demonstrates the DSP on seeded simulated data; the SDR project owns hardware access and FM demodulation; oscilla consumes audio and provides audio-lab tools.

Share a small **DSP and frame specification**—bin ordering, units, timestamps, peak fields, and FM PCM format—plus golden vectors. Don’t couple the projects through internal modules or require them to run together. For oscilla, define a narrow audio-input contract, such as a browser stream of timestamped PCM frames, and surface buffering or dropped audio honestly in its measurements.

## 7. Extra mile and top risks

Make the README figures reproducible from synthetic fixtures, and have CI fail if checked-in figures are stale. Keep the Pages demo simulation-only, and scrub screenshots, metadata, fixtures, and test logs for hostnames, serials, and real station frequencies. Treat the hardware box and Pages as separate deployment configurations built from the same trunk; verify each in its intended environment.

Top risks: **waterfall performance and chart interaction; shared-tuner contention and audio latency; privacy or access-control mistakes that expose device details or let an unauthenticated caller retune the receiver.**
