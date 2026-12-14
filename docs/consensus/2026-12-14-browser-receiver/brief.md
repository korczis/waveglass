# Brief: the live page demodulates in the browser

Decided in [browser-dsp](../2026-12-13-browser-dsp/decision.md) and named as next in
[channel-width](../2026-12-14-channel-width/decision.md): the live page can run the receiver itself.

## The change

- The server gains `GET /api/iq`: the listened channel brought to 400 kS/s by algoglyph's
  channelizer (passing 130 kHz either side of the channel centre, so every mode and width fits),
  sent as little-endian 16-bit I and Q, 1.6 MB/s while connected. The radio worker runs the
  channelizer only while someone takes it, and no receiver of its own for that listener.
- The page gains a "Demodulate in: the server / this browser" switch (`rx=browser` in the
  address). In the browser, a Worker fetches `/api/iq` and runs algoglyph's receiver (the same
  wasm the demo uses) through its 16-bit ABI entry (`ag_dsp_input_i16`, `ag_dsp_run_i16`); the
  page plays what it returns and shows its own readings (SNR, pilot, stereo, RDS) under the
  frequency.
- The demo's Worker plumbing and the live page's share one helper, `WaveglassDsp.receive`.

## Questions to the reviewers

1. Is anything wrong in the stream framing (blocks, the keepalive, partial reads)?
2. Does the 16-bit wire format lose anything a listener would hear?
3. Is the switch's place and wording right, and is anything missing a listener would need?
4. What breaks under a slow network or a slow machine?
