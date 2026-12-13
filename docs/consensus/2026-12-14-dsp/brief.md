# Quorum brief: a serious radio, its DSP in algoglyph, used through WebMCP

Round 2 of waveglass (round 1: `docs/consensus/2026-12-13/`). Reviewers: independent LLMs and the
mesh peers. Answer each numbered question with a recommendation, its reason, and what you would
measure to prove it. Disagree with the premises where they are wrong.

## The owner's verdict on what exists (verbatim, Czech, with a translation)

> "ten zvuk je bordel" (the sound is a mess) · "ted se to neda poslouchat" (it cannot be listened to)
> · "ui je otresne" (the UI is awful) · "funkcionalita omezena" (functionality is limited)
> · "napoj poradne algoglyph" (connect algoglyph properly) · "doprogramuj do algoglyph potrebne
> algoritmy a ty pak pouzij - decoding, smoothing, dsp" (implement the needed algorithms in
> algoglyph, then use them) · "vzdyt algoglyph ma webmcp, tohle by mohlo cele frcet pres to a
> byt hezke tech demo vzajemne" (algoglyph has WebMCP; this could all run through it and be a
> mutual tech demo) · "doimplementuj veskere filtry, syntezy, smoothingy, analyzy, IQ, SDR"
> (implement all the filters, synthesis, smoothing, analyses, IQ, SDR) · "Flowbite application
> shell", "ergonomie first", "seriozni sdr funkcni radio" (a serious, working SDR radio).

## What exists

- **waveglass** (public, MIT): a Python server (stdlib HTTP, NumPy, SciPy, SoapySDR) next to a
  HackRF One. One shared radio worker: FFT frames over SSE (`frame/1`), demodulated 50 kHz mono
  16-bit PCM over a chunked HTTP stream, `POST /api/tune`, OpenAPI, a stdio MCP server. Browser:
  one self-contained page (Flowbite admin shell on Tailwind 4, ECharts spectrum, canvas waterfall,
  AudioWorklet ring buffer with a scheduled-buffer fallback). A seeded simulator (Python and JS)
  feeds CI and the public Pages demo. Tests: 52 unit/server tests, 23-step Playwright e2e.
- **The receiver chain today:** NCO mix → one-stage boxcar (length rate/1 MS/s) to 1 MS/s → FIR
  63 taps 110 kHz, /4 → 250 kS/s → quadrature discriminator (75 kHz) → one-pole de-emphasis
  50/75 µs → FIR 101 taps 15 kHz, /5 → 50 kHz mono. NFM and AM chains alike, with an AGC on AM.
  No stereo, no RDS, no noise reduction, no adaptive anything.
- **algoglyph** (public): algorithm visualisation plates; Rust kernels compiled to one wasm32 lab
  module that runs the native MCP server's own code in a Web Worker; every capability is one MCP
  tool natively (stdio), over HTTP routes, and in the page over **WebMCP**
  (`document.modelContext.registerTool`, Chrome origin trial). Each capability has a versioned
  contract, a reference fixture byte-compared in tests, and a plate. Today one signal capability
  exists (`algoglyph.filter.one-euro`) and a Fourier epicycles plate.
- **oscilla** (public): an acoustic lab in one HTML file (Czech UI): synth, studio graph,
  analyser, measurement with honest uncertainty. waveglass now records a WAV clip and links to
  oscilla's analyser; oscilla cannot import a WAV yet.

## Measured (2026-12-13/14)

A synthetic stereo FM broadcast with known tones (`server/fmbench.py`: pre-emphasised L/R
tones, 19 kHz pilot, 38 kHz L-R, 75 kHz deviation) through the current WFM chain:

| scene | flatness 100 Hz-12 kHz | 14 kHz | SINAD | neighbour leak |
|---|---|---|---|---|
| clean | ±0.4 dB | -3.0 dB | 67.4 dB | -87.9 dB |
| a station +20 dB at 1.9 MHz | ±0.4 dB | -3.1 dB | **36.1 dB** | **-47.9 dB** |

The boxcar does not reject a strong neighbour: 1.9 MHz aliases to 100 kHz from the channel at
about -25 dB, inside the channel filter. A real band is full of such neighbours.

On the real antenna at the receiving station (one FM broadcast channel, 8 MS/s, 1 s per row):

| LNA/VGA/AMP | IQ peak | clipped | channel PSD / median PSD | discriminator steps > 2.4 rad per s |
|---|---|---|---|---|
| 16/20/0 | 0.13 | 0 % | 16.6 dB | 5.9 |
| 24/20/0 (default) | 0.30 | 0 % | 17.3 dB | 5.9 |
| 32/30/0 | 1.43 | 0.24 % | 17.2 dB | 5.9 |
| 40/30/0 | 1.43 | 31.9 % | 17.1 dB | 5.9 |

The channel is only about 17 dB above the median of the 8 MHz band whatever the gain, so the
limit is the antenna and band, not the gain; and the same 5.9 large phase steps per second at
every gain suggests a deterministic cause (over-deviation beyond the 110 kHz channel filter,
sample drops at 8 MS/s in Python, or the stereo multiplex), not noise. Unresolved.

## Questions

1. **Why the real station sounds bad.** Rank the causes above (aliasing of neighbours, channel
   filter too narrow for over-deviating stations, the 5.9 steps/s, 8 MS/s sample drops, low
   CNR, mono of a stereo multiplex, 50 kHz output resampled by the browser) and say what
   measurement separates them.
2. **The receiver chain to build.** Specify the WFM chain stage by stage (decimation stages and
   filter types, e.g. CIC + compensator or cascaded half-bands or polyphase Kaiser FIR; channel
   bandwidth; discriminator; pilot PLL; stereo matrix with blend on weak signals; de-emphasis;
   audio rate 48 kHz to match the AudioContext; RDS) and the NFM/AM/SSB chains, with the numbers
   each stage must meet (SINAD, alias rejection, stereo separation, latency, CPU at 2/8/20 MS/s).
3. **Where the algorithms live and run.** Options:
   (a) algoglyph owns the canonical algorithms as Rust kernels with contracts and fixtures;
   waveglass's server reimplements in Python and must reproduce algoglyph's fixtures;
   (b) waveglass's server is rewritten in Rust on algoglyph's kernels crate (native speed,
   one implementation);
   (c) the server only channelises (wideband spectrum + a narrowband IQ stream, e.g. 250 kS/s
   int16 = 1 MB/s per listener) and the browser demodulates with algoglyph's wasm kernels, in an
   AudioWorklet or Worker, the same code the algoglyph plates show;
   (d) the page drives the chain through algoglyph's **WebMCP tools** (each block a tool call).
   Which, and why? Is (d) a real-time path, or a demo/inspection path beside a real-time (c)?
   What is the contract between the two repositories (crate, npm package of the wasm module,
   versioned capability ids, fixtures)?
4. **The algoglyph catalogue to add** ("all filters, synthesis, smoothing, analyses, IQ, SDR"):
   propose the list, grouped, in dependency order, with the first slice that makes the radio
   sound right. Which deserve plates (visual explanations) and which are kernels only?
5. **The UI.** The owner calls it awful. Given a Flowbite admin shell, what layout makes a
   serious radio (reference points: SDR++, SDR#, OpenWebRX, KiwiSDR)? Name the five changes that
   matter most and what "ergonomics first" means here (one screen, no scroll? keyboard? touch?).
6. **Functionality beyond listening.** Rank: stereo, RDS (PS/RT/PI), scanner and band activity,
   memories/bookmarks, recording (audio and IQ), multiple VFOs, bandwidth/filter control, noise
   reduction, squelch with hysteresis, ADS-B or other digital decoders, signal identification.
7. **Mutual tech demo.** How do waveglass, algoglyph and oscilla show each other honestly
   (waveglass uses algoglyph kernels and links each block to its plate; algoglyph's plates take a
   recorded IQ clip from waveglass; oscilla analyses waveglass audio) without coupling their
   release cycles?
8. **Risks.** Licence (no GPL code copied into MIT), CPU and battery in the browser, WebMCP's
   origin-trial status, test strategy (golden vectors across Rust, Python and JS), and anything
   that makes this plan fail.
