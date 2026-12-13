# ADR 0002: the receiver's DSP lives in algoglyph and runs in the browser

- Status: accepted, 2026-12-14
- Inputs: `docs/consensus/2026-12-14-dsp/` (brief, codex, deepseek), the owner's orders quoted in
  the brief, and these measurements.

## Measured

- Synthetic stereo broadcast through the old chain (`server/fmbench.py`): clean SINAD 67.4 dB;
  with a station +20 dB at 1.9 MHz, **36.1 dB**. The one-stage boxcar decimator folds the
  neighbour into the channel.
- Real IQ from the receiving station, the old chain against a reference (Kaiser polyphase straight
  to 250 kS/s, same back end): the difference is -31 dB at 50 Hz-1 kHz, **-16 dB at 1-5 kHz and
  -7 dB at 5-15 kHz** of the signal. The treble the owner hears is mostly folded neighbours.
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

## Order

1. algoglyph `dsp`, slice 1: NCO, Kaiser design, half-band/polyphase decimation, rational
   resampler, discriminator, de-emphasis, with fixtures and the blocker test (target: blocker
   SINAD >= 55 dB, alias rejection >= 80 dB). The radio is rebuilt on it, then measured again.
2. Stereo (pilot PLL, matrix, blend) and a pilot notch; audio at 48 kHz.
3. The UI rebuilt for one screen: spectrum and waterfall over most of the viewport with direct
   tuning and draggable filter edges, a receiver strip, a settings panel, memories.
4. RDS, squelch with hysteresis, IQ recording, scanner.

## Consequences

The Python DSP in `server/fm.py` stops being the receiver once slice 1 lands; it stays only as a
test oracle until then. Verification on hardware is limited by an 8-bit ADC and a 17 dB channel:
the numbers above 45 dB are proved on synthetic signals, quantised to int8, and say so.
