# Review: codex (gpt-6-luna)

Two runs, both from the brief and the diff.

## Run 1

1. **Framing:** The client correctly joins partial reads and processes complete 50 ms blocks; the server’s 20 ms writes need not align with them. The keepalive is a stream of zero IQ samples, though, so the receiver treats it as real signal during a stall.

2. **16-bit format:** Quantization and clipping should not be audible at normal levels. The server scales by 32767 while the DSP comment says 32768, a one-LSB difference with no practical listening impact.

3. **Switch:** Its location in Audio and the bandwidth note are useful. The page should also explain that a slow connection or machine can interrupt playback. On retuning, the browser receiver needs its state reset or reinitialized.

4. **Slow network or machine:** The server queue holds about 2.5 seconds, then drops old IQ, creating discontinuities. A slow Worker can fall behind; processing arriving blocks synchronously may also produce delayed audio.

**Defects, ranked by severity**

- **High — `server/waveglass.py`, `_iq`:** Keepalive bytes are fed to the browser as valid zero-valued IQ. During a network stall this can corrupt receiver state and produce silence or artifacts instead of merely keeping the connection open.
- **High — `src/dsp.js`, `net` / `receive`:** There is no recovery for dropped or delayed IQ. The server’s bounded queue can discard samples for a slow reader, while the Worker processes the resulting stream as continuous signal, causing audio and receiver readings to glitch.
- **Medium — `src/app.js`, `browserReceiver` and `src/dsp.js`, `receive`:** The receiver key omits tuned frequency/listen channel. Retuning changes the server’s IQ source without rebuilding the browser receiver, so filter, discriminator, and RDS state can carry across an abrupt channel change.
- **Low — `server/fm.py`, `Channel.process`:** Scaling by 32767 differs from the DSP’s documented 32768 full scale. This loses one negative full-scale code, but should not be audible.

## Run 2

1. **Framing:** The raw stream stays sample aligned: server writes and keepalives are multiples of four bytes, and the Worker carries partial reads until it has a DSP block. There are no explicit frame headers, but none are needed for this byte stream.

2. **16-bit IQ:** It should be inaudible with the HackRF’s 8-bit source. It can reduce weak-signal detail on a higher-dynamic-range SDR: clipping and quantization happen per I/Q component before the browser receiver.

3. **Switch:** The Audio section is a sensible place, and the wording explains the choice and bandwidth. Consider warning that browser demodulation needs about 1.6 MB/s and uses the listener’s CPU; the rate is shown, but the cost is easy to miss.

4. **Slow network or machine:** A slow connection can starve playback; the player reports underruns and drops buffered audio. Slow DSP can also fall behind the live stream. The server queue bounds memory, but it does not guarantee low latency.

**Defect — medium:**

- [server/waveglass.py](https://github.com/korczis/waveglass/blob/e089fc53fec3076a82ad8d4c07ce58323ef0f889/server/waveglass.py): `_run` publishes all of `held` once it reaches `IQ_BLOCK`; it does not split output into 20 ms chunks. Channelizer output size depends on the radio read size, so the 128-item IQ queue can hold several seconds of data, despite the 2.5-second comment. A slow listener can accumulate stale IQ and then hear delayed or dropped audio. Split output into fixed-size blocks before publishing.
