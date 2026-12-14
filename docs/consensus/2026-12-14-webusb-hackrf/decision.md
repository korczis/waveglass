# Decision: a HackRF attached to the browser over WebUSB

Brief: [brief.md](brief.md). Reviews: [codex](review-codex.md), [deepseek](review-deepseek.md).
Both answered from the brief alone.

## Taken

1. **8 MS/s by default, not 2.4** (codex 2). Below 8 MS/s the MAX2837's narrowest filter
   (1.75 MHz) rejects neighbours poorly; the page opens the radio at 8 MS/s and offers 2, 4, 8
   and 10 (`RATES` in `src/usb.js`); 16 and 20 leave USB 2 and a Worker no margin (deepseek 18).
2. **Whole-Hz rates with divider 1, the filter after the rate** (codex 2, 3; deepseek 1-2): the
   rate set is the rate asked for and the one the receiver and the spectrum use; the filter is
   libhackrf's choice (the widest within 75 % of the rate) and is set after the rate, which
   resets it.
3. **Every request checked; gains on the chips' steps** (codex 1, 3; deepseek 9): every control
   transfer's status is read; LNA 0-40 dB in 8 dB steps and VGA 0-62 dB in 2 dB steps, each
   answered with a status byte that must be non-zero; all requests vendor-type to the device.
4. **Board and endpoint read, never assumed** (deepseek 8): the bulk IN endpoint comes from the
   descriptor; board ids other than HackRF One (2) and its r9 (4) are refused before any other
   request; the firmware string is shown.
5. **A bounded queue that drops, and says so** (codex 4, deepseek 5): at most 8 blocks wait for
   the receiver; more are dropped and counted under the spectrum ("N dropped").
6. **Stopped on purpose, released on close, best effort on page close** (codex 6, deepseek 11):
   Disconnect switches the transceiver off, releases the interface and closes the device;
   transfers still waiting end there. `pagehide` does the same as far as it can; a crashed tab
   leaves the radio receiving until it is replugged, and the README says so.
7. **The origin is shared: open on a click only, receive only** (deepseek 12, codex 6): every
   page of korczis.github.io can see a permission granted to it, so the page never opens a radio
   by itself (no `getDevices()` at start), never sends a transmit request (the browser test
   asserts that), and offers Forget (`USBDevice.forget()`).
8. **Platform failures reported as they happen** (codex 5, deepseek 10): no WebUSB disables the
   button and says which browsers have it; a failed open names the error, with the usual causes
   (another program holds the radio, no WinUSB on Windows, no udev rule on Linux) in the text.
9. **A device model in the test, not a stub** (deepseek 14-15): `test/fake-hackrf.js` answers
   the requests as the firmware does, stalls on any other, paces samples in real time, and makes
   the station analytic complex IQ (one side of the centre) with noise and a DC offset; knobs
   drive the rare paths (no choice, another board, a stalled request, a refused gain, a stalled
   stream, a receiver that falls behind under CPU throttling, an unplug, Forget).

## Not taken, with the reason

- *Recycle transfer buffers through the Worker* (deepseek 4): WebUSB hands a new buffer per
  transfer; one copy of 256 KiB per transfer is a few percent of a core at 8 MS/s (measured by
  the receiver's own load figure).
- *Fractional resampling against the sound card's clock* (deepseek 6): the server's audio has the
  same drift and the player's buffer already absorbs it; a long listen is not yet measured.
- *FFT in the Worker, Blackman-Harris, 50 % overlap* (deepseek 17): the spectrum takes up to 64
  Hann-windowed FFTs a frame on the page; it is the same picture the server draws. The FFT
  belongs in algoglyph's ABI next, as the rest of the DSP does.
- *usbmon golden vectors* (deepseek 13): they need the radio on a Linux host without its server;
  the manual proof with the HackRF is the next act, recorded when done.
